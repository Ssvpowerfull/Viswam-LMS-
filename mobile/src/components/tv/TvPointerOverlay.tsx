import { useCallback } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewProps,
} from 'react-native';
import { tvPointerColor, useTvPointer } from './TvPointerContext';

const CURSOR_SIZE = 32;
const HALF = CURSOR_SIZE / 2;

function TvPointerGlyph({ pressed }: { pressed: boolean }) {
  return (
    <View style={[styles.glyph, pressed && styles.glyphPressed]} pointerEvents="none">
      <View style={styles.ring} />
      <View style={styles.dot} />
      <View style={styles.tail} />
    </View>
  );
}

type RootProps = ViewProps & {
  children: React.ReactNode;
};

/**
 * Wraps app content — tracks pointer movement without blocking touches.
 * On Android boxes with air mouse, onPointerMove fires for hover.
 * Touch events only drive the cursor on Platform.isTV (D-pad / touchpad remotes).
 */
export function TvPointerRoot({ children, style, ...props }: RootProps) {
  const tvPointer = useTvPointer();

  const onPointerMove = useCallback(
    (event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      if (pageX == null || pageY == null) return;
      tvPointer?.onPointerActivity(pageX, pageY);
    },
    [tvPointer],
  );

  const onTouchMove = useCallback(
    (event: GestureResponderEvent) => {
      if (!Platform.isTV) return;
      const touch = event.nativeEvent.touches?.[0];
      if (!touch) return;
      tvPointer?.onPointerActivity(touch.pageX, touch.pageY);
    },
    [tvPointer],
  );

  const onTouchStart = useCallback(
    (event: GestureResponderEvent) => {
      if (!Platform.isTV) return;
      const touch = event.nativeEvent.touches?.[0];
      if (!touch) return;
      tvPointer?.setPressed(true);
      tvPointer?.onPointerActivity(touch.pageX, touch.pageY);
    },
    [tvPointer],
  );

  const onTouchEnd = useCallback(() => {
    if (!Platform.isTV) return;
    tvPointer?.setPressed(false);
  }, [tvPointer]);

  if (!tvPointer) {
    return (
      <View style={[{ flex: 1 }, style]} {...props}>
        {children}
      </View>
    );
  }

  return (
    <View
      style={[{ flex: 1 }, style]}
      onPointerMove={onPointerMove}
      onTouchMove={onTouchMove}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
      {...props}
    >
      {children}
      <TvPointerOverlay />
    </View>
  );
}

/** On-screen pointer — Android TV / Google TV / Android boxes with air mouse. */
export function TvPointerOverlay() {
  const tvPointer = useTvPointer();
  if (!tvPointer?.visible || Platform.OS === 'web' || Platform.OS === 'ios') return null;

  const { position, pressed } = tvPointer;

  return (
    <View style={styles.overlay} pointerEvents="none">
      <View
        style={[
          styles.cursor,
          {
            transform: [
              { translateX: position.x - HALF },
              { translateY: position.y - HALF },
            ],
          },
        ]}
      >
        <TvPointerGlyph pressed={pressed} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 99999,
    elevation: 99999,
  },
  cursor: {
    position: 'absolute',
    width: CURSOR_SIZE,
    height: CURSOR_SIZE,
  },
  glyph: {
    width: CURSOR_SIZE,
    height: CURSOR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphPressed: {
    transform: [{ scale: 0.88 }],
  },
  ring: {
    position: 'absolute',
    width: CURSOR_SIZE,
    height: CURSOR_SIZE,
    borderRadius: CURSOR_SIZE / 2,
    borderWidth: 3,
    borderColor: tvPointerColor,
    backgroundColor: 'rgba(52, 211, 153, 0.18)',
    shadowColor: tvPointerColor,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ffffff',
    zIndex: 2,
  },
  tail: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    width: 10,
    height: 10,
    borderRadius: 2,
    backgroundColor: tvPointerColor,
    transform: [{ rotate: '45deg' }],
  },
});
