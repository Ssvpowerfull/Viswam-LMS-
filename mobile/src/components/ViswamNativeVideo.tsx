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

/**
 * Seeking to the exact duration lands on EOF, which puts ExoPlayer/AVPlayer into a
 * fatal error state on local files. Stop just short of it.
 */
const SEEK_EOF_GUARD_SECONDS = 0.25;
/** Collapse a burst of scrub/±10s taps into one seek instead of restarting the decoder per tap. */
const SEEK_COALESCE_MS = 120;
/** How long the reported position may lag a seek target before we trust the player again. */
const SEEK_SETTLE_MS = 2500;
const SEEK_SETTLE_TOLERANCE_SECONDS = 1;

function clampSeekTarget(target: number, duration: number): number {
  const max = Math.max(0, duration - SEEK_EOF_GUARD_SECONDS);
  return Math.min(max, Math.max(0, target));
}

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
  /** Seek target awaiting the decoder — also the position we report while it catches up. */
  const pendingSeekRef = useRef<number | null>(null);
  const seekCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekSettleDeadlineRef = useRef(0);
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

  // Keyed on `uri`, not `source`: a caller passing an unmemoized `headers` object
  // would otherwise re-run this every render and cancel a seek mid-flight.
  useEffect(() => {
    pendingSeekRef.current = null;
    seekSettleDeadlineRef.current = 0;
    if (seekCommitTimerRef.current) {
      clearTimeout(seekCommitTimerRef.current);
      seekCommitTimerRef.current = null;
    }
  }, [uri]);

  useEffect(() => {
    return () => {
      if (seekCommitTimerRef.current) clearTimeout(seekCommitTimerRef.current);
    };
  }, []);

  const togglePlayPause = useCallback(() => {
    if (player.playing) {
      player.pause();
    } else {
      player.play();
    }
  }, [player]);

  /**
   * Hold the target, report it immediately, and hand it to the decoder once the
   * tap burst settles. Firing a seek per tap makes the picture stutter and the
   * scrubber bounce between the old and new positions.
   */
  const commitSeek = useCallback(
    (target: number) => {
      pendingSeekRef.current = target;
      seekSettleDeadlineRef.current = Date.now() + SEEK_SETTLE_MS;
      onTimeUpdate?.(target, Number(player.duration) || 0);
      if (seekCommitTimerRef.current) clearTimeout(seekCommitTimerRef.current);
      seekCommitTimerRef.current = setTimeout(() => {
        seekCommitTimerRef.current = null;
        const next = pendingSeekRef.current;
        if (next == null) return;
        try {
          player.currentTime = next;
        } catch {
          // Player released mid-seek (unmount / fast refresh).
        }
      }, SEEK_COALESCE_MS);
    },
    [onTimeUpdate, player],
  );

  const seekBy = useCallback(
    (seconds: number) => {
      // Seeking before duration is known can send ExoPlayer/AVPlayer past EOF
      // and put the player into a fatal error state (common on local offline MP4s).
      const duration = Number(player.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      // Step off the pending target so repeated taps accumulate instead of all
      // measuring from the same stale decoder position.
      const base = pendingSeekRef.current ?? (Number(player.currentTime) || 0);
      commitSeek(clampSeekTarget(base + seconds, duration));
    },
    [commitSeek, player],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const duration = Number(player.duration);
      if (!Number.isFinite(duration) || duration <= 0) return;
      const target = Number(seconds);
      if (!Number.isFinite(target)) return;
      commitSeek(clampSeekTarget(target, duration));
    },
    [commitSeek, player],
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

  // Local downloads can finish loading before React attaches the status listener.
  // Read the initial state after subscribing so recovery's onReady seek is not lost.
  useEffect(() => {
    if (player.status === 'readyToPlay') {
      onReady?.();
      if (shouldPlayRef.current) player.play();
    } else if (player.status === 'error') {
      onError?.('Could not load this video.');
    }
    // Callbacks belong to this player creation, not subsequent UI renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    onPlayingChange?.(isPlaying);
  });

  useEventListener(player, 'playToEnd', () => {
    pendingSeekRef.current = null;
    onPlayToEnd?.();
  });

  useEventListener(player, 'timeUpdate', () => {
    const duration = player.duration || 0;
    const position = player.currentTime || 0;
    const pending = pendingSeekRef.current;
    if (pending != null) {
      const settled =
        Math.abs(position - pending) <= SEEK_SETTLE_TOLERANCE_SECONDS ||
        Date.now() > seekSettleDeadlineRef.current;
      if (!settled) {
        // The decoder still reports where it was before the seek. Surfacing that
        // makes the timeline snap backwards and then jump forward again.
        onTimeUpdate?.(pending, duration);
        return;
      }
      pendingSeekRef.current = null;
    }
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
        fullscreenOptions={{ enable: allowsFullscreen }}
        // Keep the TextureView out of the TV focus chain so Play → Pause handoff
        // is not stolen by the surface after playback starts.
        focusable={false}
        // Custom RN overlays (title / scrubber) punch holes in SurfaceView on Android —
        // TextureView composites correctly under absolute-positioned controls.
        {...(Platform.OS === 'android' ? { surfaceType: 'textureView' as const } : null)}
      />
    </View>
  );
  },
);

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', height: '100%', minHeight: 0, backgroundColor: '#000' },
});
