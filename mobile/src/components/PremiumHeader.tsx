import type { ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '@/src/theme';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { PortalNavButton } from '@/src/components/portal/PortalNavButton';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  onLogout?: () => void;
  /** Shows back control beside the title (e.g. About Abacus sub-screens). */
  onBack?: () => void;
  /** Jump back to Viswam LMS when the school also has the main portal. */
  onOpenViswam?: () => void;
  /** Rendered below title / subtitle (e.g. Abacus mode tabs). */
  footer?: ReactNode;
};

export function PremiumHeader({ title, subtitle, badge, onLogout, onBack, onOpenViswam, footer }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <LinearGradient
      colors={[colors.bgGradientTop, colors.bg, '#f8fafc']}
      style={[styles.gradient, { paddingTop: insets.top + spacing.md }]}
    >
      <View style={styles.topRow}>
        <ViswamLogo size="sm" showCompany={false} style={styles.brandMark} />
        {onOpenViswam ? (
          <View style={styles.topCenter} pointerEvents="box-none">
            <PortalNavButton portal="viswam" onPress={onOpenViswam} />
          </View>
        ) : null}
        <View style={styles.topActions}>
          {onLogout ? (
            <Pressable
              onPress={onLogout}
              style={styles.actionBtn}
              accessibilityLabel="Sign out"
              hitSlop={8}
            >
              <Ionicons name="log-out-outline" size={22} color={colors.navy} />
            </Pressable>
          ) : !onOpenViswam ? (
            <View style={styles.topSpacer} />
          ) : null}
        </View>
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
      {footer ? <View style={styles.footer}>{footer}</View> : null}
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
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    minHeight: 44,
  },
  brandMark: {
    flexShrink: 1,
    maxWidth: 168,
    zIndex: 2,
  },
  topCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 'auto',
    zIndex: 2,
  },
  topSpacer: {
    width: 36,
  },
  actionBtn: {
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
    fontSize: 24,
    fontWeight: '800',
    color: colors.navy,
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  footer: {
    marginTop: spacing.md,
  },
});
