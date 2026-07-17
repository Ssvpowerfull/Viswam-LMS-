import { forwardRef, useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  type PressableProps,
  type View,
  type ViewStyle,
} from 'react-native';
import { useTvPointerOnFocus } from './TvPointerContext';
import { TV } from '@/src/theme/tv';

type Props = PressableProps & {
  /** Netflix-style focus ring — default true on TV. */
  showFocusRing?: boolean;
  focusScale?: number;
  hasTVPreferredFocus?: boolean;
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
  nextFocusRight?: number;
};

/**
 * D-pad focusable pressable with scale animation, glow border, and shadow on TV.
 * No-op styling changes on phones — use instead of raw Pressable on TV layouts.
 */
export const TvFocusablePressable = forwardRef<View, Props>(function TvFocusablePressable(
  {
    onFocus,
    onBlur,
    style,
    showFocusRing = Platform.isTV,
    focusScale = TV.focusScale,
    hasTVPreferredFocus,
    ...props
  },
  forwardedRef,
) {
  const { ref: pointerRef, onFocus: syncPointer, enabled: pointerEnabled } = useTvPointerOnFocus();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const focusedRef = useRef(false);

  const animateFocus = useCallback(
    (focused: boolean) => {
      if (!showFocusRing || !Platform.isTV) return;
      Animated.spring(scaleAnim, {
        toValue: focused ? focusScale : 1,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }).start();
    },
    [focusScale, scaleAnim, showFocusRing],
  );

  const setRefs = useCallback(
    (node: View | null) => {
      pointerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef, pointerRef],
  );

  const handleFocus: NonNullable<PressableProps['onFocus']> = useCallback(
    (event) => {
      focusedRef.current = true;
      animateFocus(true);
      if (pointerEnabled) syncPointer();
      onFocus?.(event);
    },
    [animateFocus, onFocus, pointerEnabled, syncPointer],
  );

  const handleBlur: NonNullable<PressableProps['onBlur']> = useCallback(
    (event) => {
      focusedRef.current = false;
      animateFocus(false);
      onBlur?.(event);
    },
    [animateFocus, onBlur],
  );

  useEffect(() => () => scaleAnim.stopAnimation(), [scaleAnim]);

  return (
    <Animated.View style={showFocusRing && Platform.isTV ? { transform: [{ scale: scaleAnim }] } : undefined}>
      <Pressable
        ref={setRefs}
        focusable={Platform.isTV ? props.focusable !== false : props.focusable}
        hasTVPreferredFocus={hasTVPreferredFocus}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={(state) => {
          const base = typeof style === 'function' ? style(state) : style;
          if (!showFocusRing || !Platform.isTV) return base;
          const focused =
            focusedRef.current ||
            ('focused' in state && Boolean((state as { focused?: boolean }).focused));
          const focusStyle: ViewStyle = focused
            ? {
                borderColor: TV.focusColor,
                borderWidth: TV.focusBorderWidth,
                shadowColor: TV.focusColor,
                shadowOpacity: 0.55,
                shadowRadius: TV.focusShadowRadius,
                shadowOffset: { width: 0, height: 0 },
                elevation: 12,
              }
            : {};
          return [base, focusStyle];
        }}
        {...props}
      />
    </Animated.View>
  );
});
