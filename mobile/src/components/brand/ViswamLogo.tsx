import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/constants/Colors';
import { COMPANY_NAME, PRODUCT_NAME } from '@/src/lib/brand';

const LOGO_MARK = require('@/assets/images/icon.png');

type Size = 'sm' | 'md' | 'lg';

type Props = {
  size?: Size;
  variant?: 'light' | 'dark';
  showCompany?: boolean;
  /** Hide wordmark — icon only (e.g. tight nav slots). */
  iconOnly?: boolean;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
};

const sizeMap: Record<Size, { mark: number; title: number; sub: number; gap: number; radius: number }> = {
  sm: { mark: 32, title: 14, sub: 10, gap: 8, radius: 8 },
  md: { mark: 44, title: 18, sub: 11, gap: 10, radius: 10 },
  lg: { mark: 64, title: 26, sub: 13, gap: 12, radius: 12 },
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
  const titleColor = variant === 'light' ? '#FFFFFF' : Colors.primary;
  const subColor = variant === 'light' ? 'rgba(255,255,255,0.78)' : Colors.textSecondary;
  const subLine = subtitle ?? (showCompany ? `by ${COMPANY_NAME}` : undefined);

  return (
    <View style={[styles.row, { gap: s.gap }, style]} accessibilityRole="image" accessibilityLabel={PRODUCT_NAME}>
      <Image
        source={LOGO_MARK}
        style={{ width: s.mark, height: s.mark, borderRadius: s.radius }}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
      {!iconOnly ? (
        <View style={styles.textBlock}>
          <Text style={[styles.title, { fontSize: s.title, color: titleColor }]} numberOfLines={1}>
            VISWAM <Text style={styles.lmsAccent}>LMS</Text>
          </Text>
          {subLine ? (
            <Text style={[styles.sub, { fontSize: s.sub, color: subColor }]} numberOfLines={1}>
              {subLine}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },
  textBlock: {
    flexShrink: 1,
    minWidth: 0,
  },
  title: {
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  lmsAccent: {
    color: Colors.accent,
  },
  sub: {
    marginTop: 2,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
