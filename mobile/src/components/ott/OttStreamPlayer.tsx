import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  AppState,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { parsePlaybackMessage, WEB_VIDEO_PROGRESS_SCRIPT } from '@/src/lib/ott/playback-bridge';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttScreenProtectionBadge } from '@/src/components/ott/OttScreenProtectionBadge';
import { OttCastButton } from '@/src/components/ott/OttCastButton';
import { OttPlaybackControls } from '@/src/components/ott/OttPlaybackControls';
import { OttOnTvOverlay } from '@/src/components/ott/OttOnTvOverlay';
import { useOttCastHandoff } from '@/src/lib/ott-cast-handoff';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import type { ViswamNativeVideoHandle } from '@/src/components/ViswamNativeVideo';
import { useAndroidTvRemote } from '@/tv/useAndroidTvRemote';
import { getToken } from '@/src/lib/api';
import { ensureLandscapeOrientation, isDeviceLandscape } from '@/src/lib/app-orientation';
import { isHlsCastUrl, pickCastMediaUrl } from '@/src/lib/ott-cast-media';
import { ensureOttCastDiscovery } from '@/src/lib/ott-cast-discovery';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { shouldProtectOttScreen, isOttCastingAllowed } from '@/src/lib/ott-display-policy';
import { useOttWatchProgress } from '@/src/hooks/useOttWatchProgress';
import { noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';
import { refreshOttStream, type OttProgressAudience } from '@/src/lib/ott-api';
import { signedLinkExpiresSoon } from '@/src/lib/ott-link-expiry';
import { SubtitleOverlay, useSubtitleCues, useSubtitlePreference } from './SubtitleOverlay';
import {
  buildBunnyEmbedHtml,
  isNativePlayableStreamUrl,
  selectStreamPlaybackUris,
  shouldAttachPlaybackAuthHeaders,
} from '@/src/lib/ott-stream-playback';

/**
 * Safe insets for the playback stage.
 * When the window is still portrait, OttLandscapeStage rotates the surface — extra top
 * padding there crops the video under a fake letterbox.
 */
function playbackSafeInsets(insets: { top: number; bottom: number; left: number; right: number }) {
  const { width, height } = Dimensions.get('window');
  if (height > width) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  return {
    top: Math.max(insets.top, 0),
    bottom: Math.max(insets.bottom, 0),
    left: Math.max(insets.left, 0),
    right: Math.max(insets.right, 0),
  };
}
type Props = {
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  playbackUris?: string[];
  /** Sidecar .vtt/.srt rendered as an overlay (see SubtitleOverlay). */
  subtitleUrl?: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  onPlaybackProgress?: (positionSeconds: number, durationSeconds: number) => void;
  onPlaybackStopped?: () => void;
  /** When set with contentId, streamed watch time and % are saved to the Watch Log. */
  audience?: OttProgressAudience | null;
  contentId?: string | null;
  subjectId?: string;
  screenProtectionEnabled?: boolean;
  allowCasting?: boolean;
  castUrl?: string | null;
  /** Video thumbnail for the TV while it loads or is paused. */
  posterUrl?: string | null;
};

type PlayerMode = 'native' | 'embed';

/** Count a view after this much playback (wall-clock while player is open). */
const VIEW_CONFIRM_MS = 3000;
const PLAYBACK_START_TIMEOUT_MS = 8000;

function isIframeEmbed(url: string): boolean {
  return url.includes('iframe.mediadelivery.net');
}

/** Online OTT stream - native MP4/HLS first, Bunny embed WebView fallback on iOS. */
export function OttStreamPlayer({
  title,
  playbackUrl,
  hlsUrl,
  nativePlaybackUrl,
  playbackUris,
  subtitleUrl,
  onClose,
  onPlaybackStarted,
  onPlaybackProgress,
  onPlaybackStopped,
  audience,
  contentId,
  subjectId,
  screenProtectionEnabled = false,
  allowCasting = false,
  castUrl: castUrlProp,
  posterUrl,
}: Props) {
  const insets = useSafeAreaInsets();
  const { cues: subtitleCues } = useSubtitleCues(subtitleUrl);
  const [subtitlesEnabled, setSubtitlesEnabled] = useSubtitlePreference();
  const safe = playbackSafeInsets(insets);
  const startedRef = useRef(false);
  const startedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackOpenedAtRef = useRef<number | null>(null);
  const onPlaybackStartedRef = useRef(onPlaybackStarted);
  const videoRef = useRef<ViswamNativeVideoHandle>(null);
  const landscapeFallbackRef = useRef(false);
  const uriIndexRef = useRef(0);
  const [uriIndex, setUriIndex] = useState(0);
  const [playerMode, setPlayerMode] = useState<PlayerMode>('native');
  const [shouldPlay, setShouldPlay] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSeconds, setPositionSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const positionSecondsRef = useRef(0);
  const durationSecondsRef = useRef(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  // NEW-CAST-01: while casting, the TV is the player and the controls drive it.
  const castHandoff = useOttCastHandoff({
    positionRef: positionSecondsRef,
    shouldPlay,
    pauseLocal: () => {
      setShouldPlay(false);
      videoRef.current?.pause();
    },
    resumeLocalAt: (seconds, play) => {
      videoRef.current?.seekTo(seconds);
      setShouldPlay(play);
      if (play) videoRef.current?.play();
    },
  });
  const tv = castHandoff.tv;
  const [videoHeaders, setVideoHeaders] = useState<Record<string, string> | undefined>();
  const [loading, setLoading] = useState(true);

  const [livePlaybackUrl, setLivePlaybackUrl] = useState(playbackUrl);
  const embedUrl = isIframeEmbed(livePlaybackUrl) ? livePlaybackUrl : null;
  useEffect(() => {
    setLivePlaybackUrl(playbackUrl);
  }, [playbackUrl]);
  useEffect(() => {
    if (!contentId || !audience || audience === 'super-admin') return;
    const sessionStarted = Date.now();
    let failures = 0;
    const tick = () => {
      const due = signedLinkExpiresSoon(livePlaybackUrl) || Date.now() - sessionStarted >= 8 * 60 * 60 * 1000;
      if (!due) return;
      void refreshOttStream(contentId, audience).then((result) => {
        if (result.ok && result.payload.playbackUrl) {
          failures = 0;
          setLivePlaybackUrl(result.payload.playbackUrl);
        } else if (++failures >= 3 || Date.now() - sessionStarted >= 8 * 60 * 60 * 1000) {
          onClose();
        }
      });
    };
    const timer = setInterval(tick, 30_000);
    const wake = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      wake.remove();
    };
  }, [audience, contentId, livePlaybackUrl, onClose]);
  const embedHtml = useMemo(
    () => (embedUrl ? buildBunnyEmbedHtml(embedUrl) : null),
    [embedUrl],
  );

  const nativeUris = useMemo(
    () =>
      selectStreamPlaybackUris([
        ...(playbackUris || []),
        nativePlaybackUrl,
        ...(hlsUrl ? [hlsUrl] : []),
      ]),
    [playbackUris, nativePlaybackUrl, hlsUrl],
  );

  const nativeUri = playerMode === 'native' ? nativeUris[uriIndex] || null : null;
  const useNative = Platform.OS !== 'web' && playerMode === 'native' && Boolean(nativeUri);

  const playbackHeaders = useMemo(() => {
    if (!nativeUri || !shouldAttachPlaybackAuthHeaders(nativeUri)) return undefined;
    return videoHeaders;
  }, [nativeUri, videoHeaders]);
  const castingAllowed = isOttCastingAllowed(allowCasting, screenProtectionEnabled);
  useOttScreenProtection(shouldProtectOttScreen(screenProtectionEnabled, allowCasting));
  const watchProgress = useOttWatchProgress({
    audience,
    contentId,
    title,
    subjectId,
    playbackMode: 'stream',
  });
  const reportProgress = useCallback(
    (position: number, duration: number) => {
      positionSecondsRef.current = position;
      durationSecondsRef.current = duration;
      setPositionSeconds(position);
      setDurationSeconds(duration);
      onPlaybackProgress?.(position, duration);
      watchProgress.onTimeUpdate(position, duration);
    },
    [onPlaybackProgress, watchProgress.onTimeUpdate],
  );
  const reportStopped = useCallback(() => {
    noteModuleUsagePlayback(false);
    onPlaybackStopped?.();
    watchProgress.forceFlush(positionSecondsRef.current, durationSecondsRef.current);
  }, [onPlaybackStopped, watchProgress.forceFlush]);
  const castMediaUrl = useMemo(
    () =>
      pickCastMediaUrl([
        castUrlProp,
        ...nativeUris,
        hlsUrl,
        nativePlaybackUrl,
        embedUrl ? null : playbackUrl,
      ]),
    [castUrlProp, nativeUris, hlsUrl, nativePlaybackUrl, embedUrl, playbackUrl],
  );
  const castFallbackUrl =
    hlsUrl && castMediaUrl && !isHlsCastUrl(castMediaUrl) ? hlsUrl : null;
  // S-02: Cast retry/reconnect after the 4-hour link expiry gets fresh signed links for this view.
  const refreshCastUrls = useMemo(() => {
    if (!contentId || !audience || audience === 'super-admin') return undefined;
    return async () => {
      const res = await refreshOttStream(contentId, audience);
      if (!res.ok) return null;
      const p = res.payload;
      const url = pickCastMediaUrl([p.castUrl, ...(p.mp4Urls || []), p.mp4Url, p.hlsUrl, p.nativePlaybackUrl]);
      if (!url) return null;
      return { url, fallbackUrl: p.hlsUrl && !isHlsCastUrl(url) ? p.hlsUrl : null };
    };
  }, [contentId, audience]);
  // When protection is on the Cast control is hidden; when off, pre-warm discovery.
  useEffect(() => {
    if (!castingAllowed) return;
    void ensureOttCastDiscovery();
  }, [castingAllowed]);

  useEffect(() => {
    uriIndexRef.current = 0;
    setUriIndex(0);
    const preferEmbed = shouldUseWebVideoFallback() && Boolean(embedUrl);
    const hasNative = nativeUris.length > 0;
    setPlayerMode(
      preferEmbed ? 'embed' : hasNative ? 'native' : embedUrl ? 'embed' : 'native',
    );
    setShouldPlay(true);
    setIsPlaying(false);
    setPositionSeconds(0);
    setDurationSeconds(0);
    positionSecondsRef.current = 0;
    durationSecondsRef.current = 0;
    setLoadError(null);
    setLoading(true);
    startedRef.current = false;
    playbackOpenedAtRef.current = null;
    landscapeFallbackRef.current = false;
  }, [nativeUris.join('|'), embedUrl, playbackUrl]);

  const ensureLandscapePlayback = useCallback(async () => {
    if (Platform.OS === 'web') return;
    // Stay inside OttPlaybackModal - native enterFullscreen() hides our Back chrome.
    if (await isDeviceLandscape()) {
      landscapeFallbackRef.current = true;
      return;
    }
    await ensureLandscapeOrientation();
    if (await isDeviceLandscape()) {
      landscapeFallbackRef.current = true;
    }
  }, []);

  useEffect(() => {
    void ensureLandscapePlayback();
  }, [ensureLandscapePlayback]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    try {
      StatusBar.setHidden(true, 'fade');
    } catch {
      /* ignore */
    }
    return () => {
      try {
        StatusBar.setHidden(false, 'fade');
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    uriIndexRef.current = uriIndex;
  }, [uriIndex]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getToken();
      if (!cancelled) {
        setVideoHeaders(token ? { Authorization: `Bearer ${token}` } : undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useAndroidTvRemote({
    enabled: Platform.isTV,
    onBack: () => {
      onClose();
      return true;
    },
  });

  useEffect(() => {
    if (Platform.isTV) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  useEffect(() => {
    onPlaybackStartedRef.current = onPlaybackStarted;
  }, [onPlaybackStarted]);

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (startedTimerRef.current) {
      clearTimeout(startedTimerRef.current);
      startedTimerRef.current = null;
    }
    onPlaybackStartedRef.current?.();
  }, []);

  const scheduleStartConfirm = useCallback(() => {
    if (startedRef.current || startedTimerRef.current) return;
    if (playbackOpenedAtRef.current == null) {
      playbackOpenedAtRef.current = Date.now();
    }
    // Confirm after sustained engagement; do not reset on brief pause/buffer.
    startedTimerRef.current = setTimeout(() => {
      startedTimerRef.current = null;
      notifyStart();
    }, VIEW_CONFIRM_MS);
  }, [notifyStart]);

  const markPlaybackEngaged = useCallback(() => {
    if (playbackOpenedAtRef.current == null) {
      playbackOpenedAtRef.current = Date.now();
    }
    scheduleStartConfirm();
  }, [scheduleStartConfirm]);

  useEffect(
    () => () => {
      noteModuleUsagePlayback(false);
      if (startedTimerRef.current) {
        clearTimeout(startedTimerRef.current);
        startedTimerRef.current = null;
      }
      if (!startedRef.current && playbackOpenedAtRef.current != null) {
        const watchedMs = Date.now() - playbackOpenedAtRef.current;
        if (watchedMs >= VIEW_CONFIRM_MS) {
          startedRef.current = true;
          onPlaybackStartedRef.current?.();
        }
      }
    },
    [],
  );

  const switchToEmbed = useCallback(() => {
    if (!embedUrl) return false;
    setPlayerMode('embed');
    setLoadError(null);
    setLoading(true);
    return true;
  }, [embedUrl]);

  const tryNextUri = useCallback(() => {
    const next = uriIndexRef.current + 1;
    if (next < nativeUris.length) {
      uriIndexRef.current = next;
      setUriIndex(next);
      setLoadError(null);
      setLoading(true);
      setShouldPlay(true);
      return true;
    }
    return false;
  }, [nativeUris.length]);

  const handlePlaybackError = useCallback(() => {
    if (tryNextUri()) return;
    if (switchToEmbed()) return;
    setLoadError('Could not play stream. Check your connection or contact your school admin.');
    setLoading(false);
  }, [switchToEmbed, tryNextUri]);

  useEffect(() => {
    if (!loading || loadError) return;
    const timer = setTimeout(() => {
      handlePlaybackError();
    }, PLAYBACK_START_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [loading, loadError, nativeUri, playerMode, handlePlaybackError]);

  const handleEmbedLoad = useCallback(() => {
    setLoading(false);
    markPlaybackEngaged();
    void ensureLandscapePlayback();
  }, [markPlaybackEngaged, ensureLandscapePlayback]);

  const handlePlaybackMessage = (raw: string) => {
    const message = parsePlaybackMessage(raw);
    if (!message) return;
    if (message.event === 'timeupdate') {
      reportProgress(message.seconds!, message.duration!);
    } else if (message.event === 'play') {
      noteModuleUsagePlayback(true);
      markPlaybackEngaged();
    } else {
      noteModuleUsagePlayback(false);
      reportStopped();
    }
  };

  let media: ReactNode = null;

  if (playerMode === 'embed' && embedHtml) {
    media = (
      <WebView
        source={{ html: embedHtml }}
        style={styles.media}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        onLoadEnd={handleEmbedLoad}
        onMessage={(event) => handlePlaybackMessage(event.nativeEvent.data)}
        onError={() => {
          setLoadError('Could not load the online player. Check your connection and try again.');
          setLoading(false);
        }}
      />
    );
  } else if (useNative && nativeUri) {
    media = (
      <ViswamVideoPlayer
        ref={videoRef}
        key={nativeUri}
        uri={nativeUri}
        title={title}
        headers={playbackHeaders}
        style={styles.media}
        contentFit="contain"
        nativeControls={false}
        allowsFullscreen={false}
        castingAllowed={castingAllowed}
        shouldPlay={shouldPlay && !castHandoff.castingRef.current}
        onReady={() => {
          setLoading(false);
          if (shouldPlay && !castHandoff.castingRef.current) {
            requestAnimationFrame(() => {
              if (!castHandoff.castingRef.current) videoRef.current?.play();
            });
          }
          void ensureLandscapePlayback();
        }}
        onPlayingChange={(playing) => {
          // One player at a time: the TV has the video.
          if (playing && castHandoff.castingRef.current) {
            videoRef.current?.pause();
            return;
          }
          setIsPlaying(playing);
          noteModuleUsagePlayback(playing);
          if (playing) {
            setLoading(false);
            markPlaybackEngaged();
            void ensureLandscapePlayback();
          } else {
            reportStopped();
          }
        }}
        onPlayToEnd={reportStopped}
        onTimeUpdate={(position, duration) => {
          // Clear spinner even if play/ready events were missed (common with TextureView).
          if (position > 0 || duration > 0) setLoading(false);
          reportProgress(position, duration);
        }}
        onError={handlePlaybackError}
      />
    );
  } else if (livePlaybackUrl && isNativePlayableStreamUrl(livePlaybackUrl)) {
    media = (
      <WebView
        source={{ uri: livePlaybackUrl }}
        injectedJavaScript={WEB_VIDEO_PROGRESS_SCRIPT}
        onMessage={(event) => handlePlaybackMessage(event.nativeEvent.data)}
        style={styles.media}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onLoadEnd={() => {
          setLoading(false);
          markPlaybackEngaged();
          void ensureLandscapePlayback();
        }}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
      />
    );
  } else {
    media = (
      <View style={styles.unavailable}>
        <Text style={styles.errorText}>Stream unavailable for this device.</Text>
        <Pressable onPress={onClose} style={styles.errorBtn}>
          <Text style={styles.errorBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.stage,
          {
            // Pad the stage (not margin the VideoView) so contain scaling never crops under the status bar.
            paddingTop: safe.top,
            paddingBottom: safe.bottom,
            paddingLeft: safe.left,
            paddingRight: safe.right,
          },
        ]}
      >
        <View style={styles.mediaFrame}>
          {media}
          {tv && useNative && nativeUri && !loadError ? <OttOnTvOverlay name={tv.name} volume={tv.volume} /> : null}
          {useNative && nativeUri && !loadError ? (
            <SubtitleOverlay
              cues={subtitleCues}
              positionSeconds={positionSeconds}
              visible={subtitlesEnabled}
              raised={!isPlaying}
            />
          ) : null}
          {useNative && nativeUri && !loadError ? (
            <OttPlaybackControls
              title={title}
              playing={tv ? tv.playing : isPlaying}
              positionSeconds={tv ? tv.position : positionSeconds}
              durationSeconds={tv ? tv.duration || durationSeconds : durationSeconds}
              resetKey={nativeUri}
              onClose={onClose}
              subtitlesAvailable={subtitleCues.length > 0}
              subtitlesEnabled={subtitlesEnabled}
              onToggleSubtitles={() => setSubtitlesEnabled(!subtitlesEnabled)}
              onTogglePlay={() => {
                if (!tv && castHandoff.castingRef.current) return;
                if (tv) {
                  if (tv.playing) tv.pause();
                  else tv.play();
                } else if (isPlaying) {
                  setShouldPlay(false);
                  videoRef.current?.pause();
                } else {
                  setShouldPlay(true);
                  videoRef.current?.play();
                }
              }}
              onSeek={(seconds) => {
                if (tv) tv.seek(seconds);
                else if (!castHandoff.castingRef.current) videoRef.current?.seekTo(seconds);
              }}
              topRight={
                castingAllowed ? (
                  <OttCastButton
                    visible
                    mediaUrl={castMediaUrl}
                    fallbackUrl={castFallbackUrl}
                    title={title}
                    refreshUrls={refreshCastUrls}
                    posterUrl={posterUrl || undefined}
                    getStartTime={castHandoff.getStartTime}
                    onTvState={castHandoff.onTvState}
                    audience={audience === 'teacher' || audience === 'admin' ? audience : 'student'}
                    contentId={contentId}
                  />
                ) : null
              }
            />
          ) : null}
        </View>
      </View>

      <OttScreenProtectionBadge visible={screenProtectionEnabled} />

      {playerMode === 'embed' || !useNative ? (
        <>
          <OttCastButton
            visible={castingAllowed}
            embedMode={playerMode === 'embed'}
            mediaUrl={castMediaUrl}
            fallbackUrl={castFallbackUrl}
            title={title}
            refreshUrls={refreshCastUrls}
            posterUrl={posterUrl || undefined}
            getStartTime={castHandoff.getStartTime}
            onTvState={castHandoff.onTvState}
            audience={audience === 'teacher' || audience === 'admin' ? audience : 'student'}
            contentId={contentId}
          />
          <VideoPlayerTopChrome title={title} onClose={onClose} compact />
        </>
      ) : null}

      {loading && !loadError ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#34d399" />
          <Text style={styles.loadingText}>
            {playerMode === 'embed' ? 'Loading player…' : 'Starting playback…'}
          </Text>
        </View>
      ) : null}

      {loadError ? (
        <View style={styles.errorOverlay} pointerEvents="box-none">
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            onPress={() => {
              if (switchToEmbed()) return;
              setShouldPlay(true);
              setLoadError(null);
              setLoading(true);
            }}
            style={styles.errorBtn}
          >
            <Text style={styles.errorBtnText}>{embedUrl ? 'Try online player' : 'Try again'}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.errorBtnSecondary}>
            <Text style={styles.errorBtnSecondaryText}>Close</Text>
          </Pressable>
        </View>
      ) : null}

      {Platform.isTV ? (
        <TvFocusablePressable
          focusable
          style={[styles.tvBackBtn, { top: safe.top + 6, left: Math.max(safe.left, 8) }]}
          onPress={onClose}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TvFocusablePressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', minHeight: 0 },
  stage: { flex: 1, minHeight: 0, backgroundColor: '#000' },
  mediaFrame: { flex: 1, minHeight: 0, backgroundColor: '#000', position: 'relative' },
  tvBackBtn: {
    position: 'absolute',
    zIndex: 210,
    elevation: 210,
    padding: 8,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  media: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 0,
    backgroundColor: '#000',
  },
  unavailable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: 12,
    zIndex: 50,
  },
  loadingText: { color: '#fff', fontSize: 14 },
  errorOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    zIndex: 150,
    elevation: 150,
  },
  errorText: { color: '#fff', textAlign: 'center', fontSize: 15, lineHeight: 22 },
  errorBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  errorBtnText: { color: '#0B1F3A', fontWeight: '600' },
  errorBtnSecondary: { paddingVertical: 8, paddingHorizontal: 16 },
  errorBtnSecondaryText: { color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
});
