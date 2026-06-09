import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '@/src/theme';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  onLogout?: () => void;
  /** Shows back control beside the title (e.g. About Abacus sub-screens). */
  onBack?: () => void;
};

export function PremiumHeader({ title, subtitle, badge, onLogout, onBack }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <LinearGradient
      colors={[colors.bgGradientTop, colors.bg, '#f8fafc']}
      style={[styles.gradient, { paddingTop: insets.top + spacing.md }]}
    >
      <View style={styles.topRow}>
        <ViswamLogo size="sm" showCompany={false} style={styles.brandMark} />
        {onLogout ? (
          <Pressable
            onPress={onLogout}
            style={styles.logoutBtn}
            accessibilityLabel="Sign out"
            hitSlop={8}
          >
            <Ionicons name="log-out-outline" size={22} color={colors.navy} />
          </Pressable>
        ) : (
          <View style={styles.topSpacer} />
        )}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <View style={styles.titleRow}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={styles.backBtn}
            accessibilityLabel="Go back"
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={22} color={colors.navy} />
          </Pressable>
        ) : null}
        <View style={styles.titleBlock}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  gradient: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    minHeight: 36,
  },
  brandMark: {
    flex: 1,
    minWidth: 0,
  },
  topSpacer: {
    width: 36,
  },
  logoutBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,168,107,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.45)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  badgeText: {
    color: colors.emerald,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  backBtn: {
    width: 36,
    height: 36,
    marginTop: 2,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.navy,
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
});
