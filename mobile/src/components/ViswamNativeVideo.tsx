import { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useEventListener } from 'expo';import {
  useVideoPlayer,
  VideoView,
  type VideoContentFit,
  type VideoSource,
} from 'expo-video';

export type ViswamNativeVideoProps = {
  uri: string;
  headers?: Record<string, string>;
  style?: StyleProp<ViewStyle>;
  contentFit?: VideoContentFit;
  nativeControls?: boolean;
  shouldPlay?: boolean;
  onReady?: () => void;
  onError?: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onPlayToEnd?: () => void;
};

/** Native video playback via expo-video (replaces deprecated expo-av Video on SDK 54+). */
export function ViswamNativeVideo({
  uri,
  headers,
  style,
  contentFit = 'contain',
  nativeControls = true,
  shouldPlay = true,
  onReady,
  onError,
  onPlayingChange,
  onPlayToEnd,
}: ViswamNativeVideoProps) {
  const source = useMemo<VideoSource>(
    () => (headers ? { uri, headers } : uri),
    [uri, headers],
  );

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
  });

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') {
      onReady?.();
      if (shouldPlay) {
        player.play();
      }
    }
    if (status === 'error') {
      onError?.();
    }
  });

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    onPlayingChange?.(isPlaying);
  });

  useEventListener(player, 'playToEnd', () => {
    onPlayToEnd?.();
  });

  return (
    <View style={[styles.fill, style]}>
      <VideoView
        player={player}
        style={styles.fill}
        contentFit={contentFit}
        nativeControls={nativeControls}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', height: '100%' },
});
