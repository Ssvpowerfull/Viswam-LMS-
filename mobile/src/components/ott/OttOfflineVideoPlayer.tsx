import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttScreenProtectionBadge } from '@/src/components/ott/OttScreenProtectionBadge';
import { OttCastButton } from '@/src/components/ott/OttCastButton';
import { OttPlaybackControls } from '@/src/components/ott/OttPlaybackControls';
import { Colors } from '@/constants/Colors';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import type { ViswamNativeVideoHandle } from '@/src/components/ViswamNativeVideo';
import { toPlaybackUri, type OfflineOttFile } from '@/src/lib/ott-offline';
import { resolveOfflineCastMediaUrl, stopOfflineCastServer } from '@/src/lib/ott-offline-cast';
import { ensureLandscapeOrientation, isDeviceLandscape } from '@/src/lib/app-orientation';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { useOttWatchProgress } from '@/src/hooks/useOttWatchProgress';
import type { OttProgressAudience } from '@/src/lib/ott-api';

function playbackSafeInsets(insets: { top: number; bottom: number; left: number; right: number }) {
  return {
    top: Math.max(insets.top, 0),
    bottom: Math.max(insets.bottom, 0),
    left: Math.max(insets.left, 0),
    right: Math.max(insets.right, 0),
  };
}

type Props = {
  file: OfflineOttFile;
  onClose: () => void;
  screenProtectionEnabled?: boolean;
  /** When true, Chromecast / AirPlay stay available even if screenshots are blocked. */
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
  const playbackUri = toPlaybackUri(file.localUri);
  const castingAllowed = allowCasting || !screenProtectionEnabled;
  useOttScreenProtection(screenProtectionEnabled);
  const progress = useOttWatchProgress({
    audience,
    contentId: file.contentId,
    title: file.title,
    subjectId,
  });

  useEffect(() => {
    setEnded(false);
    setLoadError(null);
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
  }, [file.contentId, playbackUri]);

  useEffect(() => {
    let cancelled = false;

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
      void stopOfflineCastServer();
    };
  }, [file]);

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
    playbackEngagedRef.current = false;
    seekRecoverAttemptsRef.current = 0;
    resumeAfterRecoverRef.current = 0;
    setReplayKey((k) => k + 1);
    landscapeFallbackRef.current = false;
  }, []);

  const handlePlaybackError = useCallback((_message?: string) => {
    // Seek/forward on a local file can briefly put expo-video into error even after
    // successful start. Remount once and resume instead of showing a fatal redownload UI.
    if (playbackEngagedRef.current && seekRecoverAttemptsRef.current < 1) {
      seekRecoverAttemptsRef.current += 1;
      resumeAfterRecoverRef.current = Math.max(0, positionSecondsRef.current);
      setLoadError(null);
      setEnded(false);
      setShouldPlay(true);
      setIsPlaying(false);
      setReplayKey((k) => k + 1);
      return;
    }
    setLoadError('Could not play this file. Try downloading again when online.');
  }, []);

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
      StatusBar.setTranslucent(true);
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
            }}
            onPlayingChange={(playing) => {
              setIsPlaying(playing);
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

          {!loadError && !ended ? (
            <OttPlaybackControls
              title={file.title}
              playing={isPlaying}
              positionSeconds={positionSeconds}
              durationSeconds={durationSeconds}
              resetKey={`${file.contentId}-${replayKey}`}
              onClose={onClose}
              onTogglePlay={() => {
                if (isPlaying) {
                  setShouldPlay(false);
                  videoRef.current?.pause();
                } else {
                  setShouldPlay(true);
                  videoRef.current?.play();
                }
              }}
              onSeek={(seconds) => videoRef.current?.seekTo(seconds)}
              topRight={
                castingAllowed ? (
                  <OttCastButton
                    visible
                    offlineDownload
                    castPreparing={castPreparing}
                    mediaUrl={castMediaUrl}
                    title={file.title}
                  />
                ) : null
              }
            />
          ) : null}

          {loadError ? (
            <View style={styles.endOverlay}>
              <Text style={styles.endTitle}>{loadError}</Text>
              <Pressable style={styles.replayBtn} onPress={replay}>
                <Ionicons name="play" size={28} color={Colors.primaryForeground} />
                <Text style={styles.replayBtnText}>Try again</Text>
              </Pressable>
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
    ...StyleSheet.absoluteFillObject,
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
