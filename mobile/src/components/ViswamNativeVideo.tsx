import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useEventListener } from 'expo';
import {
  useVideoPlayer,
  VideoView,
  type VideoContentFit,
  type VideoSource,
} from 'expo-video';
import { useAndroidTvRemote } from '@/tv/useAndroidTvRemote';
import { TV } from '@/src/theme/tv';

export type ViswamNativeVideoProps = {
  uri: string;
  headers?: Record<string, string>;
  style?: StyleProp<ViewStyle>;
  contentFit?: VideoContentFit;
  nativeControls?: boolean;
  /** When false, hide the native fullscreen control (use when a modal already owns fullscreen UI). */
  allowsFullscreen?: boolean;
  shouldPlay?: boolean;
  /** When true on iOS, enables AirPlay / external playback (blocked when screen protection is on). */
  castingAllowed?: boolean;
  onReady?: () => void;
  /** Optional native error message from expo-video (when available). */
  onError?: (message?: string) => void;
  onPlayingChange?: (playing: boolean) => void;
  onPlayToEnd?: () => void;
  onTimeUpdate?: (positionSeconds: number, durationSeconds: number) => void;
};

export type ViswamNativeVideoHandle = {
  enterFullscreen: () => Promise<void>;
  play: () => void;
  pause: () => void;
  togglePlayPause: () => void;
  seekBy: (seconds: number) => void;
  seekTo: (seconds: number) => void;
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
      allowsFullscreen = true,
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
  const videoViewRef = useRef<ComponentRef<typeof VideoView> | null>(null);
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

  const togglePlayPause = useCallback(() => {
    if (player.playing) {
      player.pause();
    } else {
      player.play();
    }
  }, [player]);

  const seekBy = useCallback(
    (seconds: number) => {
      // Seeking before duration is known can send ExoPlayer/AVPlayer past EOF
      // and put the player into a fatal error state (common on local offline MP4s).
      const duration = Number(player.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const position = Number(player.currentTime) || 0;
      const next = Math.max(0, Math.min(duration, position + seconds));
      player.currentTime = next;
    },
    [player],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const duration = Number(player.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const target = Number(seconds);
      if (!Number.isFinite(target)) return;
      const next = Math.max(0, Math.min(duration, target));
      player.currentTime = next;
    },
    [player],
  );

  useAndroidTvRemote({
    enabled: Platform.isTV,
    onPlay: () => {
      player.play();
      return true;
    },
    onPause: () => {
      player.pause();
      return true;
    },
    onPlayPause: () => {
      togglePlayPause();
      return true;
    },
    onRewind: () => {
      seekBy(-TV.seekStepSeconds);
      return true;
    },
    onFastForward: () => {
      seekBy(TV.seekStepSeconds);
      return true;
    },
    onLeft: () => {
      seekBy(-TV.seekStepSeconds);
      return true;
    },
    onRight: () => {
      seekBy(TV.seekStepSeconds);
      return true;
    },
    onSelect: () => {
      togglePlayPause();
      return true;
    },
  });

  useImperativeHandle(ref, () => ({
    enterFullscreen: async () => {
      const view = videoViewRef.current as { enterFullscreen?: () => Promise<void> } | null;
      await view?.enterFullscreen?.();
    },
    play: () => player.play(),
    pause: () => player.pause(),
    togglePlayPause,
    seekBy,
    seekTo,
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

  // Pause before unmount so Android ExoPlayer isn't torn down while still playing
  // (reload / host destroy can otherwise hit "accessed on the wrong thread").
  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        // Player may already be released during fast refresh.
      }
    };
  }, [player]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'readyToPlay') {
      onReady?.();
      if (shouldPlayRef.current) {
        player.play();
      }
    }
    if (status === 'error') {
      onError?.(error?.message);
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
        // expo-video types differ between native/web player shapes
        player={player as never}
        style={styles.fill}
        contentFit={contentFit}
        nativeControls={nativeControls}
        allowsFullscreen={allowsFullscreen}
        // Custom RN overlays (title / scrubber) punch holes in SurfaceView on Android —
        // TextureView composites correctly under absolute-positioned controls.
        {...(Platform.OS === 'android' && !nativeControls ? { surfaceType: 'textureView' as const } : null)}
      />
    </View>
  );
  },
);

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', height: '100%', minHeight: 0, backgroundColor: '#000' },
});
