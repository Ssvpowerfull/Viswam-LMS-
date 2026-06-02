import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
  headerExtra?: ReactNode;
  scrollProps?: ScrollViewProps;
};

/** Consistent super-admin native page chrome (light, structured). */
export function SuperAdminPageShell({
  title,
  subtitle,
  badge,
  children,
  headerExtra,
  scrollProps,
}: Props) {
  const { theme } = useTheme();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        {...scrollProps}
      >
        <View style={styles.header}>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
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
