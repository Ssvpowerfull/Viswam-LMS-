import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useEventListener } from 'expo';
import {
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
  /** When true on iOS, enables AirPlay / external playback (blocked when screen protection is on). */
  castingAllowed?: boolean;
  onReady?: () => void;
  onError?: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onPlayToEnd?: () => void;
  onTimeUpdate?: (positionSeconds: number, durationSeconds: number) => void;
};

export type ViswamNativeVideoHandle = {
  enterFullscreen: () => Promise<void>;
};

/** Native video playback via expo-video (replaces deprecated expo-av Video on SDK 54+). */
export const ViswamNativeVideo = forwardRef<ViswamNativeVideoHandle, ViswamNativeVideoProps>(
  function ViswamNativeVideo(
    {
      uri,
      headers,
      style,
      contentFit = 'contain',
      nativeControls = true,
      shouldPlay = true,
      castingAllowed = false,
      onReady,
      onError,
      onPlayingChange,
      onPlayToEnd,
      onTimeUpdate,
    },
    ref,
  ) {
  const videoViewRef = useRef<VideoView>(null);
  const shouldPlayRef = useRef(shouldPlay);
  const source = useMemo<VideoSource>(
    () => (headers ? { uri, headers } : uri),
    [uri, headers],
  );

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.5;
    if (Platform.OS === 'ios') {
      p.allowsExternalPlayback = castingAllowed;
    }
  });

  useEffect(() => {
    if (Platform.OS === 'ios') {
      player.allowsExternalPlayback = castingAllowed;
    }
  }, [player, castingAllowed]);

  useEffect(() => {
    shouldPlayRef.current = shouldPlay;
  }, [shouldPlay]);

  useImperativeHandle(ref, () => ({
    enterFullscreen: async () => {
      await videoViewRef.current?.enterFullscreen();
    },
  }));

  useEffect(() => {
    if (shouldPlay) {
      player.play();
      return;
    }
    // Native controls own play/pause during scrubbing; forcing pause here breaks resume after seek.
    if (!nativeControls) {
      player.pause();
    }
  }, [player, shouldPlay, source, nativeControls]);

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') {
      onReady?.();
      if (shouldPlayRef.current) {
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

  useEventListener(player, 'timeUpdate', () => {
    const duration = player.duration || 0;
    const position = player.currentTime || 0;
    if (duration > 0 || position > 0) {
      onTimeUpdate?.(position, duration);
    }
  });

  return (
    <View style={[styles.fill, style]}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={styles.fill}
        contentFit={contentFit}
        nativeControls={nativeControls}
        allowsFullscreen
      />
    </View>
  );
  },
);

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', height: '100%' },
});
