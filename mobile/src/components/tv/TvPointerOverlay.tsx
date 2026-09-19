import { useCallback, useRef, useState, useEffect } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  Animated,
  UIManager,
  type GestureResponderEvent,
  type ViewProps,
} from 'react-native';
import { tvPointerColor, useTvPointer } from './TvPointerContext';

const CURSOR_SIZE = 40;
const HALF = CURSOR_SIZE / 2;

function TvPointerGlyph({ pressed }: { pressed: boolean }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: pressed ? 0.78 : 1, friction: 5, useNativeDriver: true }).start();
  }, [pressed, scale]);
  return (
    <Animated.View style={[styles.glyph, { transform: [{ scale }] }]} pointerEvents="none">
      <View style={styles.ring} />
      <View style={styles.dot} />
      <View style={styles.tail} />
    </Animated.View>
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

  const onPointerMove = useCallback<NonNullable<ViewProps['onPointerMove']>>(
    (event) => {
      if (event.nativeEvent.pointerType === 'touch') return;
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
      onFocus={(event) => {
        props.onFocus?.(event);
        if (!Platform.isTV && !tvPointer.visible) return;
        // Also handles modal controls, whose focus never reaches MainActivity.
        UIManager.measureInWindow(event.nativeEvent.target, (x, y, width, height) => {
          tvPointer.focusAt({ x, y, width, height });
        });
      }}
    >
      {children}
      <TvPointerOverlay />
    </View>
  );
}

/** On-screen pointer — Android TV / Google TV / Android boxes with air mouse. */
export function TvPointerOverlay() {
  const tvPointer = useTvPointer();
  const overlayRef = useRef<View>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  if (!tvPointer?.visible || Platform.OS === 'web' || Platform.OS === 'ios') return null;

  const { position, pressed, focusBounds } = tvPointer;

  return (
    <View ref={overlayRef} collapsable={false} style={styles.overlay} pointerEvents="none" accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={() => overlayRef.current?.measureInWindow((x, y) => setOrigin({ x, y }))}>
      {focusBounds ? <View style={[styles.focusFrame, {
        left: focusBounds.x - origin.x, top: focusBounds.y - origin.y,
        width: focusBounds.width, height: focusBounds.height,
        borderColor: pressed ? '#FFFFFF' : tvPointerColor,
      }]} /> : null}
      <View
        style={[
          styles.cursor,
          {
            transform: [
              { translateX: position.x - origin.x - HALF },
              { translateY: position.y - origin.y - HALF },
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
  focusFrame: { position: 'absolute', borderWidth: 3, borderRadius: 12, backgroundColor: 'rgba(52,211,153,0.08)' },
  overlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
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
