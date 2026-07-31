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
  /**
   * White curved chip behind the mark — matches desktop auth (`vd-logo-chip`)
   * so the orange curve reads clearly on dark backgrounds.
   */
  chip?: boolean;
  style?: StyleProp<ViewStyle>;
};

const sizeMap: Record<Size, { height: number; sub: number; chipPadH: number; chipPadV: number }> = {
  xs: { height: 28, sub: 10, chipPadH: 8, chipPadV: 2 },
  sm: { height: 40, sub: 11, chipPadH: 10, chipPadV: 4 },
  md: { height: 52, sub: 12, chipPadH: 12, chipPadV: 4 },
  lg: { height: 72, sub: 13, chipPadH: 14, chipPadV: 6 },
  xl: { height: 88, sub: 14, chipPadH: 16, chipPadV: 6 },
  '2xl': { height: 112, sub: 15, chipPadH: 20, chipPadV: 8 },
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
  chip = false,
  style,
}: Props) {
  const s = sizeMap[size];
  const { width, height } = viswamLogoImageSize(size);
  const subColor = variant === 'light' ? 'rgba(255,255,255,0.78)' : Colors.textSecondary;
  const subLine = subtitle ?? (showCompany ? PRODUCT_TAGLINE : undefined);

  const mark = (
    <Image
      source={LOGO_IMAGE}
      style={chip ? { height: Math.round(height * 1.08), width: Math.round(width * 1.08) } : { height, width }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );

  return (
    <View style={[styles.wrap, style]} accessibilityRole="image" accessibilityLabel={PRODUCT_NAME}>
      {chip ? (
        <View
          style={[
            styles.chip,
            {
              paddingHorizontal: s.chipPadH,
              paddingVertical: s.chipPadV,
            },
          ]}
        >
          {mark}
        </View>
      ) : (
        mark
      )}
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
  chip: {
    overflow: 'hidden',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sub: {
    marginTop: 4,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
