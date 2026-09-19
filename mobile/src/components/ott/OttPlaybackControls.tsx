import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Platform,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { usePlayerChromeVisibility } from '@/src/hooks/usePlayerChromeVisibility';
import { useTvPointer } from '@/src/components/tv/TvPointerContext';

type Props = {
  title: string;
  playing: boolean;
  positionSeconds: number;
  durationSeconds: number;
  resetKey?: string | number;
  onClose: () => void;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  /** Cast / AirPlay stays discoverable when playback chrome hides. */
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
 * Shared OTT chrome for stream + offline.
 * Center: single play when paused. Transport (±10, scrubber) lives in the bottom bar only.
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
  const tvPointer = useTvPointer();
  const tvControls = Platform.isTV || Boolean(tvPointer?.visible);
  const { chromeVisible, showChrome, toggleChrome } = usePlayerChromeVisibility({
    playing,
    resetKey,
    keepVisible: tvControls,
  });
  const barWidthRef = useRef(0);
  /** Page x of the track's left edge, captured at touch-down. */
  const barLeftRef = useRef(0);
  const transportPlayRef = useRef<View>(null);
  /** One-shot: after center Play starts playback, park TV focus on bottom Pause. */
  const [preferTransportFocus, setPreferTransportFocus] = useState(false);
  const wasPlayingRef = useRef(playing);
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

  // Center Play unmounts when playing becomes true. Without a focus handoff the
  // TV cursor freezes (D-pad keys alone never invent a cursor position).
  useEffect(() => {
    const startedPlaying = playing && !wasPlayingRef.current;
    wasPlayingRef.current = playing;
    if (!startedPlaying) {
      if (!playing) setPreferTransportFocus(false);
      return;
    }
    showChrome();
    setPreferTransportFocus(true);
    const t = setTimeout(() => {
      tvPointer?.syncFocusRef(transportPlayRef);
    }, 32);
    return () => clearTimeout(t);
  }, [playing, showChrome, tvPointer]);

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

  const skipBy = useCallback(
    (delta: number) => {
      seekToSeconds(displayPositionSeconds + delta);
      showChrome();
    },
    [displayPositionSeconds, seekToSeconds, showChrome],
  );

  return (
    <View style={styles.root} pointerEvents="box-none">
      <Pressable style={styles.tapCatcher} focusable={!tvControls} onPress={toggleChrome} accessibilityLabel="Toggle controls" />

      <VideoPlayerTopChrome title={title} onClose={onClose} compact visible={chromeVisible} />
      {/* Above the full-screen tap catcher so Cast / AirPlay always receive touches. */}
      {topRight ? (
        <View style={styles.topRightSlot} pointerEvents="box-none">
          {topRight}
        </View>
      ) : null}

      <View
        style={[styles.layer, !chromeVisible && styles.layerHidden]}
        pointerEvents={chromeVisible ? 'box-none' : 'none'}
      >
        {/* Only a single center play when paused — no ±10 trio covering the video. */}
        {!playing ? (
          <View style={styles.centerWrap} pointerEvents="box-none">
            <Pressable
              onPress={() => {
                onTogglePlay();
                showChrome();
              }}
              style={({ pressed }) => [styles.centerPlay, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Play"
            >
              <Ionicons name="play" size={36} color="#fff" style={styles.playIconOffset} />
            </Pressable>
          </View>
        ) : null}

        <View
          style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 8) + 6 }]}
          pointerEvents="box-none"
        >
          <View style={styles.bottomRow}>
            <Pressable
              ref={transportPlayRef}
              hasTVPreferredFocus={preferTransportFocus}
              onFocus={() => setPreferTransportFocus(false)}
              onPress={() => {
                onTogglePlay();
                showChrome();
              }}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={22} color="#fff" />
            </Pressable>

            <Pressable
              onPress={() => skipBy(-10)}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Rewind 10 seconds"
            >
              <Ionicons name="play-back" size={18} color="#fff" />
              <Text style={styles.skipBadge}>10</Text>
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

            <Text style={styles.time}>{formatTime(durationSeconds)}</Text>

            <Pressable
              onPress={() => {
                if (durationSeconds <= 0) {
                  showChrome();
                  return;
                }
                skipBy(10);
              }}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Forward 10 seconds"
            >
              <Ionicons name="play-forward" size={18} color="#fff" />
              <Text style={styles.skipBadge}>10</Text>
            </Pressable>

            {subtitlesAvailable && onToggleSubtitles ? (
              <Pressable
                onPress={() => {
                  onToggleSubtitles();
                  showChrome();
                }}
                hitSlop={10}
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
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    zIndex: 200,
  },
  tapCatcher: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    zIndex: 1,
  },
  topRightSlot: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    bottom: 0,
    zIndex: 40,
    elevation: 40,
  },
  layer: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    opacity: 1,
    zIndex: 2,
  },
  layerHidden: {
    opacity: 0,
  },
  centerWrap: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  centerPlay: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.96 }],
  },
  playIconOffset: {
    marginLeft: 3,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingTop: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBadge: {
    position: 'absolute',
    bottom: 4,
    color: '#fff',
    fontSize: 8,
    fontWeight: '800',
  },
  time: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '600',
    minWidth: 34,
    fontVariant: ['tabular-nums'],
  },
  ccBtn: {
    minWidth: 34,
    height: 26,
    paddingHorizontal: 6,
    borderRadius: 6,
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
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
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
    height: 3,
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
    marginLeft: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E11D48',
    top: 9,
  },
});
