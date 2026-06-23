import { StyleSheet, View, type ViewProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';

type Props = ViewProps & {
  children: React.ReactNode;
  intensity?: number;
  padding?: boolean;
};

/** Frosted glass panel — themed translucent surface (no native blur; avoids JitPack BlurView on Android builds). */
export function DsGlassPanel({ children, padding = true, style, ...rest }: Props) {
  useTheme();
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

  return (
    <View style={[styles.wrap, style]} {...rest}>
      <View style={[StyleSheet.absoluteFill, styles.fallback]} />
      <View style={styles.inner}>{children}</View>
    </View>
  );
}
