import { forwardRef, useCallback } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { useTvPointerOnFocus } from './TvPointerContext';

type Props = PressableProps;

/**
 * Pressable that moves the TV on-screen pointer when focused (D-pad / remote).
 * No-op on phones — use on TV layouts instead of raw Pressable when pointer sync matters.
 */
export const TvFocusablePressable = forwardRef<View, Props>(function TvFocusablePressable(
  { onFocus, ...props },
  forwardedRef,
) {
  const { ref: pointerRef, onFocus: syncPointer, enabled } = useTvPointerOnFocus();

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
      if (enabled) syncPointer();
      onFocus?.(event);
    },
    [enabled, onFocus, syncPointer],
  );

  return <Pressable ref={setRefs} onFocus={handleFocus} {...props} />;
});
