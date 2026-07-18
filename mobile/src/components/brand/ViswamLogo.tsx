import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/constants/Colors';
import { PRODUCT_NAME, PRODUCT_TAGLINE } from '@/src/lib/brand';

const LOGO_IMAGE = require('@/assets/skillhour.png');
/** Native asset pixel size - keep box aspect locked to the file. */
const LOGO_ASSET_WIDTH = 791;
const LOGO_ASSET_HEIGHT = 315;
const LOGO_ASPECT = LOGO_ASSET_WIDTH / LOGO_ASSET_HEIGHT;

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

type Props = {
  size?: Size;
  variant?: 'light' | 'dark';
  showCompany?: boolean;
  iconOnly?: boolean;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
};

const sizeMap: Record<Size, { height: number; sub: number }> = {
  xs: { height: 28, sub: 10 },
  sm: { height: 40, sub: 11 },
  md: { height: 52, sub: 12 },
  lg: { height: 72, sub: 13 },
  xl: { height: 88, sub: 14 },
  '2xl': { height: 112, sub: 15 },
};

/** Exact rendered logo image size for a given `ViswamLogo` size token. */
export function viswamLogoImageSize(size: Size = 'md'): { width: number; height: number } {
  const height = sizeMap[size].height;
  return { width: Math.round(height * LOGO_ASPECT), height };
}

export function ViswamLogo({
  size = 'md',
  variant = 'dark',
  showCompany = true,
  iconOnly = false,
  subtitle,
  style,
}: Props) {
  const s = sizeMap[size];
  const { width, height } = viswamLogoImageSize(size);
  const subColor = variant === 'light' ? 'rgba(255,255,255,0.78)' : Colors.textSecondary;
  const subLine = subtitle ?? (showCompany ? PRODUCT_TAGLINE : undefined);

  return (
    <View style={[styles.wrap, style]} accessibilityRole="image" accessibilityLabel={PRODUCT_NAME}>
      <Image
        source={LOGO_IMAGE}
        style={{ height, width }}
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
    alignSelf: 'flex-start',
  },
  sub: {
    marginTop: 4,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
