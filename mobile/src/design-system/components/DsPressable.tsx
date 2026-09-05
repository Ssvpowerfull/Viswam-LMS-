import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { type PressableProps, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';

type Props = PressableProps & {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  accessibilityLabel: string;
};

/** Accessible pressable with minimum 44pt touch target. */
export function DsPressable({ children, style, accessibilityLabel, ...rest }: Props) {
  const { theme } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        { minHeight: theme.layout.minTouchTarget, justifyContent: 'center' },
        style,
        pressed && { opacity: 0.88, transform: [{ scale: theme.motion.pressScale.default }] },
      ]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}
