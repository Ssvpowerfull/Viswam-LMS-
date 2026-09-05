import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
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
  /** Show the CC button (a subtitle file exists for this video). */
  subtitlesAvailable?: boolean;
  subtitlesEnabled?: boolean;
  onToggleSubtitles?: () => void;
};

/** How close the player must get before we drop the optimistic scrub thumb. */
const SEEK_CATCHUP_SECONDS = 0.85;
/** Drop optimistic UI if the player never catches up (stall / error). */
const SEEK_OPTIMISTIC_TIMEOUT_MS = 2500;

function formatTime(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const s = Math.floor(totalSeconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

/**
 * Title + back stay visible while playing. Scrubber / transport auto-hide on tap timeout.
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
  subtitlesAvailable = false,
  subtitlesEnabled = false,
  onToggleSubtitles,
}: Props) {
  const insets = useSafeAreaInsets();
  const { chromeVisible, showChrome, toggleChrome } = usePlayerChromeVisibility({
    playing,
    resetKey,
  });
  const barWidthRef = useRef(0);
  /** Page x of the track's left edge, captured at touch-down. */
  const barLeftRef = useRef(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPositionSeconds, setScrubPositionSeconds] = useState<number | null>(null);
  const scrubPositionRef = useRef<number | null>(null);
  /** Holds the thumb at the seek target until the player reports catching up. */
  const [optimisticPosition, setOptimisticPosition] = useState<number | null>(null);
  const optimisticTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Where playback sat when the seek was armed - tells a forward seek from a backward one. */
  const optimisticFromRef = useRef(0);
  const positionSecondsRef = useRef(positionSeconds);

  useEffect(() => {
    positionSecondsRef.current = positionSeconds;
  }, [positionSeconds]);

  useEffect(() => {
    return () => {
      if (optimisticTimeoutRef.current) clearTimeout(optimisticTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (optimisticPosition == null || isScrubbing) return;
    // Playback running past a forward target also counts as caught up — otherwise the
    // thumb sticks at the seek point while the picture moves on. Backward seeks are
    // excluded: their pre-seek position already sits past the target, and treating
    // that as caught up snapped the thumb back to where the drag started.
    const caughtUp =
      Math.abs(positionSeconds - optimisticPosition) <= SEEK_CATCHUP_SECONDS ||
      (optimisticFromRef.current <= optimisticPosition && positionSeconds > optimisticPosition);
    if (caughtUp) {
      setOptimisticPosition(null);
      if (optimisticTimeoutRef.current) {
        clearTimeout(optimisticTimeoutRef.current);
        optimisticTimeoutRef.current = null;
      }
    }
  }, [positionSeconds, optimisticPosition, isScrubbing]);

  const displayPositionSeconds =
    isScrubbing && scrubPositionSeconds != null
      ? scrubPositionSeconds
      : optimisticPosition != null
        ? optimisticPosition
        : positionSeconds;

  const progress =
    durationSeconds > 0 ? Math.min(1, Math.max(0, displayPositionSeconds / durationSeconds)) : 0;

  const armOptimistic = useCallback((seconds: number) => {
    optimisticFromRef.current = positionSecondsRef.current;
    setOptimisticPosition(seconds);
    if (optimisticTimeoutRef.current) clearTimeout(optimisticTimeoutRef.current);
    optimisticTimeoutRef.current = setTimeout(() => {
      optimisticTimeoutRef.current = null;
      setOptimisticPosition(null);
    }, SEEK_OPTIMISTIC_TIMEOUT_MS);
  }, []);

  const seekToSeconds = useCallback(
    (seconds: number) => {
      if (durationSeconds <= 0) return;
      const next = Math.min(durationSeconds, Math.max(0, seconds));
      armOptimistic(next);
      onSeek(next);
    },
    [armOptimistic, durationSeconds, onSeek],
  );

  const secondsFromEvent = useCallback(
    (e: GestureResponderEvent) => {
      if (durationSeconds <= 0 || barWidthRef.current <= 0) return null;
      // pageX measured against the track's own left edge. locationX is relative to
      // whichever view the touch landed on, so grabbing the thumb resolved it against
      // the 12px thumb instead of the bar and the drag landed at a wrong timestamp.
      const x = e.nativeEvent.pageX - barLeftRef.current;
      const ratio = Math.min(1, Math.max(0, x / barWidthRef.current));
      return ratio * durationSeconds;
    },
    [durationSeconds],
  );

  const onScrubGrant = useCallback(
    (e: GestureResponderEvent) => {
      // The track owns the touch (its children are pointerEvents="none"), so this
      // resolves the bar's page origin exactly, with no async measure race.
      barLeftRef.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
      const seconds = secondsFromEvent(e);
      if (seconds == null) return;
      scrubPositionRef.current = seconds;
      setIsScrubbing(true);
      setOptimisticPosition(null);
      setScrubPositionSeconds(seconds);
      showChrome();
    },
    [secondsFromEvent, showChrome],
  );

  const onScrubMove = useCallback(
    (e: GestureResponderEvent) => {
      const seconds = secondsFromEvent(e);
      if (seconds == null) return;
      scrubPositionRef.current = seconds;
      setScrubPositionSeconds(seconds);
    },
    [secondsFromEvent],
  );

  const onScrubEnd = useCallback(() => {
    const target = scrubPositionRef.current;
    scrubPositionRef.current = null;
    setIsScrubbing(false);
    setScrubPositionSeconds(null);
    if (target != null) {
      seekToSeconds(target);
    }
    showChrome();
  }, [seekToSeconds, showChrome]);

  return (
    <View style={styles.root} pointerEvents="box-none">
      <Pressable style={styles.tapCatcher} onPress={toggleChrome} accessibilityLabel="Toggle controls" />

      {/* Title/back and cast share the scrubber's auto-hide clock (chromeVisible) —
          same layer, not pinned open. */}
      <VideoPlayerTopChrome title={title} onClose={onClose} compact visible={chromeVisible} />
      {chromeVisible ? topRight : null}

      <View
        style={[styles.layer, !chromeVisible && styles.layerHidden]}
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
      >
        <View style={styles.centerWrap} pointerEvents="box-none">
          <View style={styles.centerRow}>
            <Pressable
              onPress={() => {
                seekToSeconds(displayPositionSeconds - 10);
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
                if (durationSeconds <= 0) {
                  showChrome();
                  return;
                }
                seekToSeconds(displayPositionSeconds + 10);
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

            <Text style={styles.time}>{formatTime(displayPositionSeconds)}</Text>

            <View
              style={styles.trackHit}
              onLayout={(e: LayoutChangeEvent) => {
                barWidthRef.current = e.nativeEvent.layout.width;
              }}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={onScrubGrant}
              onResponderMove={onScrubMove}
              onResponderRelease={onScrubEnd}
              onResponderTerminate={onScrubEnd}
              // Keep the gesture once it starts - handing the responder to an ancestor
              // mid-drag commits the seek at whatever point the drag died at.
              onResponderTerminationRequest={() => false}
            >
              <View style={styles.track} pointerEvents="none">
                <View style={[styles.trackFill, { width: `${progress * 100}%` }]} />
              </View>
              <View
                pointerEvents="none"
                style={[styles.thumb, { left: `${Math.min(100, Math.max(0, progress * 100))}%` }]}
              />
            </View>

            <Text style={styles.time}>
              -
              {formatTime(
                durationSeconds > 0 ? Math.max(0, durationSeconds - displayPositionSeconds) : 0,
              )}
            </Text>

            {subtitlesAvailable && onToggleSubtitles ? (
              <Pressable
                onPress={() => {
                  onToggleSubtitles();
                  showChrome();
                }}
                hitSlop={12}
                style={[styles.ccBtn, subtitlesEnabled && styles.ccBtnOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: subtitlesEnabled }}
                accessibilityLabel={subtitlesEnabled ? 'Hide subtitles' : 'Show subtitles'}
              >
                <Text style={[styles.ccText, subtitlesEnabled && styles.ccTextOn]}>CC</Text>
              </Pressable>
            ) : null}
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
  ccBtn: {
    minWidth: 40,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  ccBtnOn: {
    backgroundColor: '#fff',
    borderColor: '#fff',
  },
  ccText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  ccTextOn: {
    color: '#111',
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
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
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
