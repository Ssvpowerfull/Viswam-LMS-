import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/constants/Colors';
import { PRODUCT_NAME, PRODUCT_TAGLINE } from '@/src/lib/brand';

const LOGO_IMAGE = require('@/assets/skillhour.jpeg');

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

type Props = {
  size?: Size;
  variant?: 'light' | 'dark';
  showCompany?: boolean;
  iconOnly?: boolean;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
};

const sizeMap: Record<Size, { height: number; sub: number; widthFactor: number }> = {
  xs: { height: 28, sub: 10, widthFactor: 2.6 },
  sm: { height: 52, sub: 11, widthFactor: 3.2 },
  md: { height: 72, sub: 12, widthFactor: 3.2 },
  lg: { height: 104, sub: 13, widthFactor: 3.2 },
  xl: { height: 120, sub: 14, widthFactor: 3.2 },
  '2xl': { height: 152, sub: 15, widthFactor: 3.2 },
};

export function ViswamLogo({
  size = 'md',
  variant = 'dark',
  showCompany = true,
  iconOnly = false,
  subtitle,
  style,
}: Props) {
  const s = sizeMap[size];
  const subColor = variant === 'light' ? 'rgba(255,255,255,0.78)' : Colors.textSecondary;
  const subLine = subtitle ?? (showCompany ? PRODUCT_TAGLINE : undefined);

  return (
    <View style={[styles.wrap, style]} accessibilityRole="image" accessibilityLabel={PRODUCT_NAME}>
      <Image
        source={LOGO_IMAGE}
        style={{ height: s.height, width: s.height * s.widthFactor, maxWidth: size === 'xs' ? 96 : '100%' }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      {!iconOnly && subLine ? (
        <Text style={[styles.sub, { fontSize: s.sub, color: subColor }]} numberOfLines={1}>
          {subLine}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'flex-start',
    minWidth: 0,
    maxWidth: '100%',
  },
  sub: {
    marginTop: 4,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
