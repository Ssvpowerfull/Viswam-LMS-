import { forwardRef, useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  type PressableProps,
  type View,
  type ViewStyle,
} from 'react-native';
import { useTvPointer, useTvPointerOnFocus } from './TvPointerContext';
import { TV } from '@/src/theme/tv';

type Props = PressableProps & {
  /** Netflix-style focus ring - default true on TV. */
  showFocusRing?: boolean;
  focusScale?: number;
  hasTVPreferredFocus?: boolean;
  nextFocusUp?: number;
  nextFocusDown?: number;
  nextFocusLeft?: number;
  nextFocusRight?: number;
};

/**
 * D-pad focusable pressable with scale, glow border, and shadow on TV.
 * No-op styling changes on phones - use instead of raw Pressable on TV layouts.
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
  const [focused, setFocused] = useState(false);
  const pointer = useTvPointer();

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
      setFocused(true);
      if (pointerEnabled) syncPointer();
      onFocus?.(event);
    },
    [onFocus, pointerEnabled, syncPointer],
  );

  const handleBlur: NonNullable<PressableProps['onBlur']> = useCallback(
    (event) => {
      setFocused(false);
      onBlur?.(event);
    },
    [onBlur],
  );

  return (
    <Pressable
      {...props}
      ref={setRefs}
      focusable={props.disabled ? false : Platform.isTV ? props.focusable !== false : props.focusable}
      hasTVPreferredFocus={hasTVPreferredFocus}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onPressIn={(event) => {
        if (pointer?.visible) pointer.setPressed(true);
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => {
        pointer?.setPressed(false);
        props.onPressOut?.(event);
      }}
      style={(state) => {
        const base = typeof style === 'function' ? style(state) : style;
        if (!showFocusRing || !Platform.isTV) return base;
        const focusStyle: ViewStyle = focused && !props.disabled
          ? {
              transform: [{ scale: focusScale }],
              zIndex: 2,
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
    />
  );
});
