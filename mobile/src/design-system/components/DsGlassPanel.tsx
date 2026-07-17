import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';

type Props = ViewProps & {
  children: React.ReactNode;
  intensity?: number;
  padding?: boolean;
};

/** Frosted glass panel - iOS/Android blur with themed fallback. */
export function DsGlassPanel({ children, intensity = 40, padding = true, style, ...rest }: Props) {
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    wrap: {
      borderRadius: t.radius.card,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: t.colors.surfaceGlassBorder,
      ...(t.shadows.sm as object),
    },
    inner: {
      padding: padding ? t.layout.cardPadding : 0,
    },
    fallback: {
      backgroundColor: t.colors.surfaceGlass,
    },
  }));

  const tint = theme.isDark ? 'dark' : 'light';

  return (
    <View style={[styles.wrap, style]} {...rest}>
      {Platform.OS === 'web' ? (
        <View style={[StyleSheet.absoluteFill, styles.fallback]} />
      ) : (
        <BlurView intensity={intensity} tint={tint} style={StyleSheet.absoluteFill} />
      )}
      <View style={styles.inner}>{children}</View>
    </View>
  );
}
