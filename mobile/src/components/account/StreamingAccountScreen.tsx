import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountActionSheet } from '@/src/components/account/AccountActionSheet';
import { AccountMenuRow } from '@/src/components/account/AccountMenuRow';
import { ThemeAppearancePicker } from '@/src/components/account/ThemeAppearancePicker';
import { ChangePasswordSection } from '@/src/components/ChangePasswordSection';
import { AccountOttUsagePanel } from '@/src/components/ott/AccountOttUsagePanel';
import { useAuth } from '@/src/lib/auth';
import { withFromAccount } from '@/src/lib/account-navigation';
import type { OttAudience } from '@/src/lib/ott-api';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export type MobileAccountAudience = OttAudience | 'super-admin';

type Props = {
  audience: MobileAccountAudience;
  fallbackName: string;
  /** Optional subtitle under the name (e.g. Platform owner). */
  roleCaption?: string;
  showUsage?: boolean;
  showAppearance?: boolean;
  signOutRedirect?: Href;
  /** Teacher Account → assigned students' practice & assessment reports. */
  studentReportsHref?: string | null;
  /** Account → this user's own practice & assessment reports. */
  myReportsHref?: string | null;
  /** Teacher Account → OMR scanner (not shown in bottom nav). */
  omrScannerHref?: string | null;
  /** Account → OMR results (student / admin / teacher). */
  omrResultsHref?: string | null;
  /** Account → OMR leaderboard (topper + ranks, overall and subject-wise). */
  omrLeaderboardHref?: string | null;
  /** Admin Account → school-wide results summary across all OMR assessments. */
  omrSchoolResultsHref?: string | null;
};

/** Shared account hub - profile, settings menu, password sheet, sign out. */
export function StreamingAccountScreen({
  audience,
  fallbackName,
  roleCaption,
  showUsage = audience !== 'super-admin',
  showAppearance = false,
  signOutRedirect = audience === 'super-admin' ? '/login' : '/home',
  studentReportsHref,
  myReportsHref,
  omrScannerHref,
  omrResultsHref,
  omrLeaderboardHref,
  omrSchoolResultsHref,
}: Props) {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const { colors, isDark } = useAppAppearance();
  const tabBarInset = useTabBarBottomInset();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);

  const ottAudience: OttAudience | null =
    audience === 'super-admin' ? null : audience;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        scrollView: { flex: 1 },
        scroll: {
          flexGrow: 1,
          paddingHorizontal: layout.screenPadding,
          paddingTop: spacing['4'],
          paddingBottom: Math.max(spacing['10'], tabBarInset + spacing['6']),
          gap: spacing['4'],
        },
        pageTitle: {
          color: colors.text,
          fontSize: 28,
          fontWeight: '800',
          letterSpacing: -0.5,
        },
        profileCard: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 16,
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        avatar: {
          width: 52,
          height: 52,
          borderRadius: 26,
          backgroundColor: colors.accentMuted,
          borderWidth: 1,
          borderColor: colors.chipActiveBorder,
          alignItems: 'center',
          justifyContent: 'center',
        },
        avatarText: {
          color: colors.accent,
          fontSize: 18,
          fontWeight: '800',
        },
        profileText: { flex: 1, gap: 4 },
        name: {
          color: colors.text,
          fontSize: 18,
          fontWeight: '800',
        },
        meta: {
          color: colors.textMuted,
          fontSize: 13,
        },
        roleBadge: {
          alignSelf: 'flex-start',
          marginTop: 4,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: colors.chipActiveBg,
          borderWidth: 1,
          borderColor: colors.chipActiveBorder,
        },
        roleBadgeText: {
          color: colors.chipActiveText,
          fontSize: 11,
          fontWeight: '700',
        },
        menuCard: {
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
        },
      }),
    [colors, tabBarInset],
  );

  const displayName = user?.fullName || user?.email || user?.username || fallbackName;
  const username = (user as { username?: string })?.username;
  const loginId = username || user?.email || '';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You can sign back in anytime on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await signOut();
            router.replace(signOutRedirect);
          })();
        },
      },
    ]);
  };

  return (
    <>
      <SafeAreaView style={styles.root} edges={['top']}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces
          alwaysBounceVertical
        >
          <Text style={styles.pageTitle}>Account</Text>

          <View style={styles.profileCard}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials || '?'}</Text>
            </View>
            <View style={styles.profileText}>
              <Text style={styles.name}>{displayName}</Text>
              {loginId && loginId !== displayName ? (
                <Text style={styles.meta}>{loginId}</Text>
              ) : null}
              {user?.schoolName && audience !== 'super-admin' ? (
                <Text style={styles.meta}>{user.schoolName}</Text>
              ) : null}
              {roleCaption ? (
                <View style={styles.roleBadge}>
                  <Text style={styles.roleBadgeText}>{roleCaption}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {showAppearance ? <ThemeAppearancePicker /> : null}

          <View style={styles.menuCard}>
            {studentReportsHref ? (
              <AccountMenuRow
                icon="document-text-outline"
                label="Student Reports"
                subtitle="View practice and assessment reports"
                onPress={() => router.push(withFromAccount(studentReportsHref) as Href)}
              />
            ) : null}
            {myReportsHref ? (
              <AccountMenuRow
                icon="bar-chart-outline"
                label="My Results"
                subtitle="Your practice and assessment scores"
                onPress={() => router.push(withFromAccount(myReportsHref) as Href)}
              />
            ) : null}
            {omrScannerHref ? (
              <AccountMenuRow
                icon="scan-outline"
                label="OMR & Student List"
                subtitle="Scan answer sheets for your classes"
                onPress={() => router.push(withFromAccount(omrScannerHref) as Href)}
              />
            ) : null}
            {omrResultsHref ? (
              <AccountMenuRow
                icon="trophy-outline"
                label="OMR Results"
                subtitle="Scores and ranks from OMR assessments"
                onPress={() => router.push(withFromAccount(omrResultsHref) as Href)}
              />
            ) : null}
            {omrLeaderboardHref ? (
              <AccountMenuRow
                icon="podium-outline"
                label="Leaderboard"
                subtitle="Toppers and ranks, overall and subject-wise"
                onPress={() => router.push(withFromAccount(omrLeaderboardHref) as Href)}
              />
            ) : null}
            {omrSchoolResultsHref ? (
              <AccountMenuRow
                icon="school-outline"
                label="School Results"
                subtitle="Overall performance across all assessments"
                onPress={() => router.push(withFromAccount(omrSchoolResultsHref) as Href)}
              />
            ) : null}
            <AccountMenuRow
              icon="key-outline"
              label="Update password"
              subtitle="Change your login password"
              onPress={() => setPasswordOpen(true)}
            />
            {showUsage && ottAudience ? (
              <AccountMenuRow
                icon="stats-chart-outline"
                label="Usage"
                subtitle="Downloads and streaming data"
                onPress={() => setUsageOpen(true)}
              />
            ) : null}
            <AccountMenuRow
              icon="log-out-outline"
              label="Sign out"
              subtitle="Sign out of this device"
              destructive
              isLast
              onPress={confirmSignOut}
            />
          </View>
        </ScrollView>
      </SafeAreaView>

      <AccountActionSheet
        visible={passwordOpen}
        title="Update password"
        onClose={() => setPasswordOpen(false)}
      >
        {passwordOpen ? <ChangePasswordSection variant={isDark ? 'dark' : 'light'} /> : null}
      </AccountActionSheet>

      {showUsage && ottAudience ? (
        <AccountActionSheet visible={usageOpen} title="Data usage" onClose={() => setUsageOpen(false)}>
          {usageOpen ? <AccountOttUsagePanel audience={ottAudience} embedded /> : null}
        </AccountActionSheet>
      ) : null}
    </>
  );
}
