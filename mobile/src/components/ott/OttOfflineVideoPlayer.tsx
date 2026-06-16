import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { OttScreenProtectionBadge } from '@/src/components/ott/OttScreenProtectionBadge';
import { OttCastButton } from '@/src/components/ott/OttCastButton';
import { Colors } from '@/constants/Colors';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import type { ViswamNativeVideoHandle } from '@/src/components/ViswamNativeVideo';
import { toPlaybackUri, type OfflineOttFile } from '@/src/lib/ott-offline';

type Props = {
  file: OfflineOttFile;
  onClose: () => void;
  screenProtectionEnabled?: boolean;
};

/** Full-screen offline player — landscape only while playing. */
export function OttOfflineVideoPlayer({
  file,
  onClose,
  screenProtectionEnabled = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const [ended, setEnded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showChrome, setShowChrome] = useState(true);
  const [shouldPlay, setShouldPlay] = useState(true);
  const [replayKey, setReplayKey] = useState(0);
  const videoRef = useRef<ViswamNativeVideoHandle>(null);
  const playbackUri = toPlaybackUri(file.localUri);
  const castingAllowed = !screenProtectionEnabled;

  useEffect(() => {
    setEnded(false);
    setLoadError(null);
    setShouldPlay(true);
    setReplayKey(0);
  }, [file.contentId, playbackUri]);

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
  }, []);

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <ViswamVideoPlayer
          ref={videoRef}
          key={`${file.contentId}-${replayKey}`}
          uri={playbackUri}
          title={file.title}
          contentFit="cover"
          nativeControls
          castingAllowed={castingAllowed}
          shouldPlay={shouldPlay}
          onPlayingChange={setShouldPlay}
          onPlayToEnd={() => setEnded(true)}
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

      {showChrome ? (
        <VideoPlayerTopChrome title={file.title} onClose={onClose} closeLabel="Back" />
      ) : (
        <Pressable
          style={[styles.showChromeBtn, { top: Math.max(insets.top, 10) + 8 }]}
          onPress={() => setShowChrome(true)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Show player controls"
        >
          <Ionicons name="eye-outline" size={22} color="#fff" />
        </Pressable>
      )}

      <OttScreenProtectionBadge visible={screenProtectionEnabled} />
      <OttCastButton
        visible={castingAllowed}
        onEnterFullscreen={async () => {
          await videoRef.current?.enterFullscreen();
        }}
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
  showChromeBtn: {
    position: 'absolute',
    right: 12,
    zIndex: 200,
    elevation: 200,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  stage: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#000',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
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
