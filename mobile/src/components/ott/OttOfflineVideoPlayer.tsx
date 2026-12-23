import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Dimensions,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttScreenProtectionBadge } from '@/src/components/ott/OttScreenProtectionBadge';
import { OttCastButton } from '@/src/components/ott/OttCastButton';
import { OttPlaybackControls } from '@/src/components/ott/OttPlaybackControls';
import { OttOnTvOverlay } from '@/src/components/ott/OttOnTvOverlay';
import { useOttCastHandoff } from '@/src/lib/ott-cast-handoff';
import { Colors } from '@/constants/Colors';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import type { ViswamNativeVideoHandle } from '@/src/components/ViswamNativeVideo';
import {
  dropOfflineOttIfCorrupt,
  toPlaybackUri,
  type OfflineOttFile,
} from '@/src/lib/ott-offline';
import { releaseOfflineCastServer, resolveOfflineCastMediaUrl } from '@/src/lib/ott-offline-cast';
import { ensureLandscapeOrientation, isDeviceLandscape } from '@/src/lib/app-orientation';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { shouldProtectOttScreen, isOttCastingAllowed } from '@/src/lib/ott-display-policy';
import { SubtitleOverlay, useSubtitleCues, useSubtitlePreference } from './SubtitleOverlay';
import { useOttWatchProgress } from '@/src/hooks/useOttWatchProgress';
import { noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';
import type { OttProgressAudience } from '@/src/lib/ott-api';

/** When window is still portrait, OttLandscapeStage rotates — skip notch padding that crops the frame. */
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

// Auto-recovery budget for the expo-video "briefly errors after a local-file seek" quirk.
const MAX_SEEK_RECOVER_ATTEMPTS = 3;
// If playback stays stable this long after a recovery, reset the budget — a genuinely
// broken file re-errors well before this, so it still surfaces the fatal UI promptly.
const RECOVER_STABLE_RESET_MS = 4000;

type Props = {
  file: OfflineOttFile;
  onClose: () => void;
  screenProtectionEnabled?: boolean;
  /** When true and screen protection is off, Chromecast / AirPlay / Smart View can work. */
  allowCasting?: boolean;
  /** Omit to skip watch-progress reporting. */
  audience?: OttProgressAudience | null;
  subjectId?: string;
};

/** Full-screen offline player - landscape only while playing. */
export function OttOfflineVideoPlayer({
  file,
  onClose,
  screenProtectionEnabled = false,
  allowCasting = false,
  audience,
  subjectId,
}: Props) {
  const insets = useSafeAreaInsets();
  const safe = playbackSafeInsets(insets);
  const [ended, setEnded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** File failed its structural check — retrying the same bytes cannot help. */
  const [fileDamaged, setFileDamaged] = useState(false);
  const [shouldPlay, setShouldPlay] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSeconds, setPositionSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [replayKey, setReplayKey] = useState(0);
  const [castMediaUrl, setCastMediaUrl] = useState<string | null>(null);
  const [castPreparing, setCastPreparing] = useState(true);
  const videoRef = useRef<ViswamNativeVideoHandle>(null);
  const landscapeFallbackRef = useRef(false);
  const playbackEngagedRef = useRef(false);
  const seekRecoverAttemptsRef = useRef(0);
  const resumeAfterRecoverRef = useRef(0);
  const positionSecondsRef = useRef(0);
  // NEW-CAST-01: while casting, the TV is the player and the controls drive it.
  const castHandoff = useOttCastHandoff({
    positionRef: positionSecondsRef,
    pauseLocal: () => {
      setShouldPlay(false);
      videoRef.current?.pause();
    },
    resumeLocalAt: (seconds) => {
      videoRef.current?.seekTo(seconds);
      setShouldPlay(true);
      videoRef.current?.play();
    },
  });
  const tv = castHandoff.tv;
  const recoverResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackUri = toPlaybackUri(file.localUri);
  // Prefer the sidecar saved next to the video; fall back to the public URL
  // (works when online, e.g. a download made before subtitles were attached).
  const subtitleUri = file.subtitleLocalUri
    ? toPlaybackUri(file.subtitleLocalUri)
    : file.subtitleSourceUrl || null;
  const { cues: subtitleCues } = useSubtitleCues(subtitleUri);
  const [subtitlesEnabled, setSubtitlesEnabled] = useSubtitlePreference();
  const castingAllowed = isOttCastingAllowed(allowCasting, screenProtectionEnabled);
  useOttScreenProtection(shouldProtectOttScreen(screenProtectionEnabled, allowCasting));
  const progress = useOttWatchProgress({
    audience,
    contentId: file.contentId,
    title: file.title,
    subjectId,
    playbackMode: 'download',
  });

  useEffect(() => {
    setEnded(false);
    setLoadError(null);
    setFileDamaged(false);
    setShouldPlay(true);
    setIsPlaying(false);
    setPositionSeconds(0);
    setDurationSeconds(0);
    setReplayKey(0);
    setCastMediaUrl(null);
    setCastPreparing(true);
    playbackEngagedRef.current = false;
    seekRecoverAttemptsRef.current = 0;
    resumeAfterRecoverRef.current = 0;
    positionSecondsRef.current = 0;
    if (recoverResetTimerRef.current) {
      clearTimeout(recoverResetTimerRef.current);
      recoverResetTimerRef.current = null;
    }
  }, [file.contentId, playbackUri]);

  useEffect(() => {
    return () => {
      noteModuleUsagePlayback(false);
      if (recoverResetTimerRef.current) clearTimeout(recoverResetTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!castingAllowed) {
      setCastPreparing(false);
      setCastMediaUrl(null);
      return;
    }
    setCastPreparing(true);

    void (async () => {
      try {
        const url = await resolveOfflineCastMediaUrl(file);
        if (!cancelled) setCastMediaUrl(url);
      } catch {
        if (!cancelled) setCastMediaUrl(null);
      } finally {
        if (!cancelled) setCastPreparing(false);
      }
    })();

    return () => {
      cancelled = true;
      // C-02: keeps serving while a TV still plays this file; stops when that cast ends.
      void releaseOfflineCastServer();
    };
    // A refreshed library row must not shut down an active local Cast server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.contentId, file.localUri, castingAllowed]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const replay = useCallback(() => {
    setEnded(false);
    setShouldPlay(true);
    setLoadError(null);
    setFileDamaged(false);
    playbackEngagedRef.current = false;
    seekRecoverAttemptsRef.current = 0;
    resumeAfterRecoverRef.current = 0;
    if (recoverResetTimerRef.current) {
      clearTimeout(recoverResetTimerRef.current);
      recoverResetTimerRef.current = null;
    }
    setReplayKey((k) => k + 1);
    landscapeFallbackRef.current = false;
  }, []);

  const handlePlaybackError = useCallback((_message?: string) => {
    // Seek/forward on a local file can briefly put expo-video into error even after
    // successful start (rapid scrubbing is the common trigger). Remount and resume instead
    // of showing a fatal redownload UI. The budget resets after a stretch of stable playback,
    // so a genuinely broken file still surfaces the error quickly; it won't retry forever.
    if (recoverResetTimerRef.current) {
      clearTimeout(recoverResetTimerRef.current);
      recoverResetTimerRef.current = null;
    }
    if (playbackEngagedRef.current && seekRecoverAttemptsRef.current < MAX_SEEK_RECOVER_ATTEMPTS) {
      seekRecoverAttemptsRef.current += 1;
      resumeAfterRecoverRef.current = Math.max(0, positionSecondsRef.current);
      setLoadError(null);
      setEnded(false);
      setIsPlaying(false);
      setReplayKey((k) => k + 1);
      return;
    }
    setLoadError('Could not play this file. Try downloading again when online.');

    // A spliced or truncated file plays for a while and then fails — no amount of
    // retrying fixes it, so drop it and point the user at a fresh download.
    const scope = file.ownerScope;
    if (!scope) return;
    void dropOfflineOttIfCorrupt(file.contentId, scope).then((removed) => {
      if (!removed) return;
      setFileDamaged(true);
      setLoadError(
        'This download was damaged and has been removed. Download it again when you are online.',
      );
    });
  }, [file.contentId, file.ownerScope]);

  const ensureLandscapePlayback = useCallback(async () => {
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
    return () => progress.forceFlush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.contentId]);

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.stage,
          {
            paddingTop: safe.top,
            paddingBottom: safe.bottom,
            paddingLeft: safe.left,
            paddingRight: safe.right,
          },
        ]}
      >
        <View style={styles.mediaFrame}>
          <ViswamVideoPlayer
            ref={videoRef}
            key={`${file.contentId}-${replayKey}`}
            uri={playbackUri}
            title={file.title}
            style={styles.media}
            contentFit="contain"
            nativeControls={false}
            allowsFullscreen={false}
            castingAllowed={castingAllowed}
            shouldPlay={shouldPlay}
            onReady={() => {
              void ensureLandscapePlayback();
              const resumeAt = resumeAfterRecoverRef.current;
              if (resumeAt > 0) {
                resumeAfterRecoverRef.current = 0;
                requestAnimationFrame(() => {
                  videoRef.current?.seekTo(resumeAt);
                  if (shouldPlay) videoRef.current?.play();
                });
              }
              if (seekRecoverAttemptsRef.current > 0) {
                if (recoverResetTimerRef.current) clearTimeout(recoverResetTimerRef.current);
                recoverResetTimerRef.current = setTimeout(() => {
                  recoverResetTimerRef.current = null;
                  seekRecoverAttemptsRef.current = 0;
                }, RECOVER_STABLE_RESET_MS);
              }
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
                playbackEngagedRef.current = true;
                void ensureLandscapePlayback();
              } else {
                progress.forceFlush();
              }
            }}
            onPlayToEnd={() => {
              setEnded(true);
              setIsPlaying(false);
              noteModuleUsagePlayback(false);
              progress.forceFlush();
            }}
            onTimeUpdate={(position, duration) => {
              positionSecondsRef.current = position;
              setPositionSeconds(position);
              setDurationSeconds(duration);
              if (position > 0 || duration > 0) playbackEngagedRef.current = true;
              progress.onTimeUpdate(position, duration);
            }}
            onError={handlePlaybackError}
          />

          {tv && !loadError && !ended ? <OttOnTvOverlay name={tv.name} /> : null}

          {!loadError && !ended ? (
            <SubtitleOverlay
              cues={subtitleCues}
              positionSeconds={positionSeconds}
              visible={subtitlesEnabled}
              raised={!isPlaying}
            />
          ) : null}

          {!loadError && !ended ? (
            <OttPlaybackControls
              title={file.title}
              playing={tv ? tv.playing : isPlaying}
              positionSeconds={tv ? tv.position : positionSeconds}
              durationSeconds={tv ? tv.duration || durationSeconds : durationSeconds}
              resetKey={`${file.contentId}-${replayKey}`}
              onClose={onClose}
              subtitlesAvailable={subtitleCues.length > 0}
              subtitlesEnabled={subtitlesEnabled}
              onToggleSubtitles={() => setSubtitlesEnabled(!subtitlesEnabled)}
              onTogglePlay={() => {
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
              onSeek={(seconds) => (tv ? tv.seek(seconds) : videoRef.current?.seekTo(seconds))}
              topRight={
                castingAllowed ? (
                  <OttCastButton
                    visible
                    offlineDownload
                    castPreparing={castPreparing}
                    mediaUrl={castMediaUrl}
                    title={file.title}
                    getStartTime={castHandoff.getStartTime}
                    onTvState={castHandoff.onTvState}
                    audience={audience === 'teacher' || audience === 'admin' ? audience : 'student'}
                    contentId={file.contentId}
                  />
                ) : null
              }
            />
          ) : null}

          {loadError ? (
            <View style={styles.endOverlay}>
              <Text style={styles.endTitle}>{loadError}</Text>
              {!fileDamaged ? (
                <Pressable style={styles.replayBtn} onPress={replay}>
                  <Ionicons name="play" size={28} color={Colors.primaryForeground} />
                  <Text style={styles.replayBtnText}>Try again</Text>
                </Pressable>
              ) : null}
              <Pressable style={styles.backListBtn} onPress={onClose}>
                <Text style={styles.backListBtnText}>Back to list</Text>
              </Pressable>
            </View>
          ) : null}

          {ended && !loadError ? (
            <View style={styles.endOverlay} accessibilityViewIsModal>
              <Text style={styles.endTitle}>Finished watching</Text>
              <Pressable
                style={styles.replayBtn}
                onPress={replay}
                accessibilityRole="button"
                accessibilityLabel="Replay video"
              >
                <Ionicons name="refresh" size={28} color={Colors.primaryForeground} />
                <Text style={styles.replayBtnText}>Replay</Text>
              </Pressable>
              <Pressable
                style={styles.backListBtn}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Back to downloads"
              >
                <Text style={styles.backListBtnText}>Back to downloads</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      <OttScreenProtectionBadge visible={screenProtectionEnabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
    minHeight: 0,
  },
  stage: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#000',
  },
  mediaFrame: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#000',
    position: 'relative',
  },
  media: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 0,
    backgroundColor: '#000',
  },
  endOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 24,
    zIndex: 2,
  },
  endTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  replayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.primary,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 28,
    minWidth: 200,
    justifyContent: 'center',
  },
  replayBtnText: {
    color: Colors.primaryForeground,
    fontSize: 17,
    fontWeight: '700',
  },
  backListBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  backListBtnText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    fontWeight: '600',
  },
});
