import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/Colors';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { toPlaybackUri, type OfflineOttFile } from '@/src/lib/ott-offline';

type Props = {
  file: OfflineOttFile;
  onClose: () => void;
};

/** Full-screen offline player — landscape on TV/monitor, video fills the display. */
export function OttOfflineVideoPlayer({ file, onClose }: Props) {
  useOttLandscape(true);
  const videoRef = useRef<Video>(null);
  const [ended, setEnded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showChrome, setShowChrome] = useState(true);
  const playbackUri = toPlaybackUri(file.localUri);

  useEffect(() => {
    setEnded(false);
    setLoadError(null);
  }, [file.contentId, playbackUri]);

  const startPlayback = useCallback(async () => {
    const ref = videoRef.current;
    if (!ref) return;
    try {
      await ref.playAsync();
    } catch {
      // Native controls still allow manual play
    }
  }, []);

  const onPlaybackStatusUpdate = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;
    if (status.didJustFinish) {
      setEnded(true);
    } else if (status.isPlaying) {
      setEnded(false);
    }
  }, []);

  const replay = useCallback(async () => {
    setEnded(false);
    const ref = videoRef.current;
    if (!ref) return;
    try {
      await ref.setPositionAsync(0);
      await ref.playAsync();
    } catch {
      await ref.replayAsync();
    }
  }, []);

  return (
    <View style={styles.root}>
      <Pressable style={styles.stage} onPress={() => setShowChrome((v) => !v)}>
        <Video
          ref={videoRef}
          source={{ uri: playbackUri }}
          style={styles.video}
          useNativeControls
          resizeMode={ResizeMode.COVER}
          shouldPlay
          onLoad={() => void startPlayback()}
          onPlaybackStatusUpdate={onPlaybackStatusUpdate}
          onError={() =>
            setLoadError('Could not play this file. Try downloading again when online.')
          }
        />

        {loadError ? (
          <View style={styles.endOverlay}>
            <Text style={styles.endTitle}>{loadError}</Text>
            <Pressable style={styles.replayBtn} onPress={() => void startPlayback()}>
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
              onPress={() => void replay()}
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
      </Pressable>

      {showChrome ? (
        <View style={styles.chromeOverlay} pointerEvents="box-none">
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={12} style={styles.backBtn} accessibilityRole="button">
              <Ionicons name="chevron-back" size={24} color="#fff" />
            </Pressable>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {file.title}
            </Text>
          </View>
          {!ended && !loadError ? (
            <View style={styles.footer}>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>OFFLINE</Text>
              </View>
              <Text style={styles.footerHint}>Tap video to hide controls · fullscreen on TV</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  chromeOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  header: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  backBtn: { padding: 4 },
  headerTitle: {
    flex: 1,
    color: '#fff',
    fontWeight: '600',
    fontSize: 17,
  },
  stage: {
    flex: 1,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  endOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 24,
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
  footer: {
    padding: 16,
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  footerHint: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.accentLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.accent,
  },
});
