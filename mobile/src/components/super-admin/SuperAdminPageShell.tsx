import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { SuperAdminBackBar } from '@/src/components/super-admin/SuperAdminBackBar';
import { goBackOrSuperAdminHome } from '@/src/lib/super-admin-back';

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
  headerExtra?: ReactNode;
  scrollProps?: ScrollViewProps & React.RefAttributes<ScrollView>;
  showBack?: boolean;
  logoSize?: LogoSize;
};

/** Consistent super-admin native page chrome (light, structured). */
export function SuperAdminPageShell({
  title,
  subtitle,
  badge,
  children,
  headerExtra,
  scrollProps,
  showBack = false,
  logoSize,
}: Props) {
  const { theme } = useTheme();
  const router = useRouter();
  const resolvedLogoSize = logoSize ?? (showBack ? 'md' : 'lg');

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      {showBack ? (
        <SuperAdminBackBar onPress={() => goBackOrSuperAdminHome(router)} label="Back" />
      ) : (
        <SafeAreaView edges={['top']} style={styles.safeTop} />
      )}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        {...scrollProps}
      >
        <View style={styles.header}>
          <ViswamLogo size={resolvedLogoSize} showCompany={false} style={styles.brandRow} />
          {badge ? (
            <View style={[styles.badge, { backgroundColor: theme.colors.successMuted }]}>
              <DsText variant="caption" color="success" style={styles.badgeText}>
                {badge}
              </DsText>
            </View>
          ) : null}
          <DsText variant="h1">{title}</DsText>
          {subtitle ? (
            <DsText variant="body" color="muted" style={styles.subtitle}>
              {subtitle}
            </DsText>
          ) : null}
          {headerExtra ? <View style={styles.headerExtra}>{headerExtra}</View> : null}
        </View>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeTop: { backgroundColor: 'transparent' },
  scroll: { flex: 1 },
  scrollContent: {
    paddingBottom: spacing['10'],
    maxWidth: layout.maxContentWidth,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['2'],
    paddingBottom: spacing['4'],
  },
  brandRow: {
    marginBottom: spacing['3'],
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: spacing['2'],
  },
  badgeText: { fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  subtitle: { marginTop: spacing['2'], lineHeight: 22 },
  headerExtra: { marginTop: spacing['4'] },
});
