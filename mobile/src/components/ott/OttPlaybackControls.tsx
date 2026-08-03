import { useCallback, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { usePlayerChromeVisibility } from '@/src/hooks/usePlayerChromeVisibility';

type Props = {
  title: string;
  playing: boolean;
  positionSeconds: number;
  durationSeconds: number;
  resetKey?: string | number;
  onClose: () => void;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  /** Cast / AirPlay — faded with the same layer as title + track. */
  topRight?: React.ReactNode;
};

function formatTime(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const s = Math.floor(totalSeconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

/**
 * Owned playback chrome: title/back and scrubber share one visibility state (no native ExoPlayer race).
 */
export function OttPlaybackControls({
  title,
  playing,
  positionSeconds,
  durationSeconds,
  resetKey,
  onClose,
  onTogglePlay,
  onSeek,
  topRight,
}: Props) {
  const insets = useSafeAreaInsets();
  const { chromeVisible, showChrome, toggleChrome } = usePlayerChromeVisibility({
    playing,
    resetKey,
  });
  const barWidthRef = useRef(0);
  const scrubbingRef = useRef(false);

  const progress =
    durationSeconds > 0 ? Math.min(1, Math.max(0, positionSeconds / durationSeconds)) : 0;

  const seekFromEvent = useCallback(
    (e: GestureResponderEvent) => {
      if (durationSeconds <= 0 || barWidthRef.current <= 0) return;
      const x = e.nativeEvent.locationX;
      const ratio = Math.min(1, Math.max(0, x / barWidthRef.current));
      onSeek(ratio * durationSeconds);
    },
    [durationSeconds, onSeek],
  );

  return (
    <View style={styles.root} pointerEvents="box-none">
      <Pressable style={styles.tapCatcher} onPress={toggleChrome} accessibilityLabel="Toggle controls" />

      <View
        style={[styles.layer, !chromeVisible && styles.layerHidden]}
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
      >
        <VideoPlayerTopChrome title={title} onClose={onClose} compact visible />
        {topRight}

        <View style={styles.centerWrap} pointerEvents="box-none">
          <View style={styles.centerRow}>
            <Pressable
              onPress={() => {
                onSeek(Math.max(0, positionSeconds - 10));
                showChrome();
              }}
              style={({ pressed }) => [styles.skipBtn, pressed && styles.centerBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Rewind 10 seconds"
            >
              <Ionicons name="play-back" size={28} color="#fff" />
              <Text style={styles.skipLabel}>10</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onTogglePlay();
                showChrome();
              }}
              style={({ pressed }) => [styles.centerBtn, pressed && styles.centerBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
            >
              <Ionicons
                name={playing ? 'pause' : 'play'}
                size={42}
                color="#fff"
                style={!playing ? styles.playIconOffset : undefined}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                // Match scrubber: never seek until duration is known.
                if (durationSeconds <= 0) {
                  showChrome();
                  return;
                }
                onSeek(Math.min(durationSeconds, positionSeconds + 10));
                showChrome();
              }}
              style={({ pressed }) => [styles.skipBtn, pressed && styles.centerBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Forward 10 seconds"
            >
              <Ionicons name="play-forward" size={28} color="#fff" />
              <Text style={styles.skipLabel}>10</Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}
          pointerEvents="box-none"
        >
          <View style={styles.bottomRow}>
            <Pressable
              onPress={() => {
                onTogglePlay();
                showChrome();
              }}
              hitSlop={12}
              style={styles.playBtn}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={26} color="#fff" />
            </Pressable>

            <Text style={styles.time}>{formatTime(positionSeconds)}</Text>

            <View
              style={styles.trackHit}
              onLayout={(e: LayoutChangeEvent) => {
                barWidthRef.current = e.nativeEvent.layout.width;
              }}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => {
                scrubbingRef.current = true;
                seekFromEvent(e);
              }}
              onResponderMove={seekFromEvent}
              onResponderRelease={() => {
                scrubbingRef.current = false;
                showChrome();
              }}
              onResponderTerminate={() => {
                scrubbingRef.current = false;
                showChrome();
              }}
            >
              <View style={styles.track}>
                <View style={[styles.trackFill, { flex: progress }]} />
                <View style={{ flex: Math.max(0.0001, 1 - progress) }} />
              </View>
              <View
                style={[styles.thumb, { left: `${Math.min(100, Math.max(0, progress * 100))}%` }]}
              />
            </View>

            <Text style={styles.time}>
              -
              {formatTime(
                durationSeconds > 0 ? Math.max(0, durationSeconds - positionSeconds) : 0,
              )}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 200,
  },
  tapCatcher: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1,
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
    opacity: 1,
    zIndex: 2,
  },
  layerHidden: {
    opacity: 0,
  },
  centerWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
  },
  skipBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  skipLabel: {
    position: 'absolute',
    bottom: 8,
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
  centerBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  centerBtnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  playIconOffset: {
    marginLeft: 4,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingTop: 12,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  time: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    minWidth: 36,
    fontVariant: ['tabular-nums'],
  },
  trackHit: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    flexDirection: 'row',
    overflow: 'hidden',
  },
  trackFill: {
    backgroundColor: '#E11D48',
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E11D48',
    top: 8,
  },
});
