import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors } from '@/src/theme';

type Props = PressableProps & {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  showLoader?: boolean;
  loaderColor?: string;
};

/** Instant visual feedback + optional spinner while action runs. */
export function QuickPressable({
  onPress,
  disabled,
  style,
  pressedStyle,
  showLoader = true,
  loaderColor = colors.navy,
  children,
  ...rest
}: Props) {
  const [busy, setBusy] = useState(false);

  const handlePress = useCallback(
    (event: Parameters<NonNullable<PressableProps['onPress']>>[0]) => {
      if (disabled || busy) return;
      setBusy(true);
      try {
        const result = onPress?.(event);
        if (result && typeof (result as Promise<void>).then === 'function') {
          void (result as Promise<void>).finally(() => setBusy(false));
          return;
        }
      } catch {
        setBusy(false);
        return;
      }
      requestAnimationFrame(() => setBusy(false));
    },
    [busy, disabled, onPress],
  );

  return (
    <Pressable
      {...rest}
      disabled={disabled || busy}
      onPress={handlePress}
      android_ripple={Platform.OS === 'android' ? { color: 'rgba(11,31,58,0.12)' } : undefined}
      style={(state) => [
        typeof style === 'function' ? style(state) : style,
        state.pressed && !busy && (pressedStyle || styles.pressed),
        busy && styles.busy,
      ]}
    >
      {state => <>
      {busy && showLoader ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="small" color={loaderColor} />
        </View>
      ) : null}
      {typeof children === "function" ? children(state) : children}
      </>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.72 },
  busy: { opacity: 0.85 },
  loaderWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
});
