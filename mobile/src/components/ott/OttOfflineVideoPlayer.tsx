import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttScreenProtectionBadge } from '@/src/components/ott/OttScreenProtectionBadge';
import { OttCastButton } from '@/src/components/ott/OttCastButton';
import { Colors } from '@/constants/Colors';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import type { ViswamNativeVideoHandle } from '@/src/components/ViswamNativeVideo';
import { toPlaybackUri, type OfflineOttFile } from '@/src/lib/ott-offline';
import { resolveOfflineCastMediaUrl, stopOfflineCastServer } from '@/src/lib/ott-offline-cast';
import { ensureLandscapeOrientation, isDeviceLandscape } from '@/src/lib/app-orientation';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { useOttWatchProgress } from '@/src/hooks/useOttWatchProgress';
import type { OttProgressAudience } from '@/src/lib/ott-api';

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
  const [ended, setEnded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shouldPlay, setShouldPlay] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  const [castMediaUrl, setCastMediaUrl] = useState<string | null>(null);
  const [castPreparing, setCastPreparing] = useState(true);
  const videoRef = useRef<ViswamNativeVideoHandle>(null);
  const landscapeFallbackRef = useRef(false);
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
    setReplayKey(0);
    setCastMediaUrl(null);
    setCastPreparing(true);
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
    setReplayKey((k) => k + 1);
    landscapeFallbackRef.current = false;
  }, []);

  const ensureLandscapePlayback = useCallback(async () => {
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

  // Final heartbeat if the player unmounts without an explicit pause/end (e.g. back button).
  useEffect(() => {
    return () => progress.forceFlush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.contentId]);

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <View
          style={[
            styles.mediaFrame,
            {
              marginTop: Math.max(insets.top, 0),
              marginBottom: Math.max(insets.bottom, 0),
              marginLeft: Math.max(insets.left, 0),
              marginRight: Math.max(insets.right, 0),
            },
          ]}
        >
          <ViswamVideoPlayer
            ref={videoRef}
            key={`${file.contentId}-${replayKey}`}
            uri={playbackUri}
            title={file.title}
            style={styles.media}
            contentFit="contain"
            nativeControls
            allowsFullscreen={false}
            castingAllowed={castingAllowed}
            shouldPlay={shouldPlay}
            onReady={() => {
              void ensureLandscapePlayback();
            }}
            onPlayingChange={(playing) => {
              if (playing) void ensureLandscapePlayback();
              else progress.forceFlush();
            }}
            onPlayToEnd={() => {
              setEnded(true);
              progress.forceFlush();
            }}
            onTimeUpdate={progress.onTimeUpdate}
            onError={() =>
              setLoadError('Could not play this file. Try downloading again when online.')
            }
          />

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
                <Text style={styles.backListBtnText}>Back to list</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      <VideoPlayerTopChrome title={file.title} onClose={onClose} compact />

      <OttScreenProtectionBadge visible={screenProtectionEnabled} />
      <OttCastButton
        visible={castingAllowed}
        offlineDownload
        castPreparing={castPreparing}
        mediaUrl={castMediaUrl}
        title={file.title}
      />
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
