import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountActionSheet } from '@/src/components/account/AccountActionSheet';
import { AccountMenuRow } from '@/src/components/account/AccountMenuRow';
import { AbacusChangePasswordSection } from '@/src/components/abacus/AbacusChangePasswordSection';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAbacusPortalNav } from '@/src/hooks/useSwitchProduct';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/src/lib/abacus/access';
import { useAuth } from '@/src/lib/auth';
import { withFromAccount } from '@/src/lib/account-navigation';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  portalRole: AbacusPortalRole;
};

function roleCaption(role: AbacusPortalRole, isSchoolLogin?: boolean) {
  if (role === 'student') return 'Abacus Student';
  return isSchoolLogin ? 'Abacus School' : 'Abacus Teacher';
}

export function AbacusProfileScreen({ portalRole }: Props) {
  const router = useRouter();
  const { signOut } = useAuth();
  const { loading, profile, error } = useAbacusPortal();
  const { hasViswam, goToViswam } = useAbacusPortalNav();
  const { colors, isDark } = useAppAppearance();
  const tabBarInset = useTabBarBottomInset();
  const [passwordOpen, setPasswordOpen] = useState(false);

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
        infoCard: {
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 16,
          paddingVertical: 4,
        },
        infoRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          gap: 12,
        },
        infoRowLast: {
          borderBottomWidth: 0,
        },
        infoLabel: {
          color: colors.textMuted,
          fontSize: 13,
          fontWeight: '600',
        },
        infoValue: {
          color: colors.text,
          fontSize: 14,
          fontWeight: '700',
          flexShrink: 1,
          textAlign: 'right',
        },
        menuCard: {
          borderRadius: 16,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
        },
        errorWrap: {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: spacing['6'],
        },
        errorText: { color: colors.danger, textAlign: 'center' },
      }),
    [colors, tabBarInset],
  );

  if (loading) return <LoadingView label="Loading account…" />;
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.errorText}>{error || 'Could not load profile'}</Text>
      </View>
    );
  }

  const displayName = profile.user.fullName || 'User';
  const loginId =
    profile.student?.username ||
    profile.user.email ||
    profile.teachers?.find((t) => t.id === profile.user.id)?.username ||
    '';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
  const ceilingLabel = formatAbacusCeilingLabel(profile.user.category, profile.user.level);
  const accessLabel = formatAbacusAccessDisplay(
    profile.user.accessSummary,
    profile.user.category,
    profile.user.level,
  );
  const caption = roleCaption(portalRole, profile.user.isSchoolLogin);
  const aboutHref =
    portalRole === 'student' ? '/abacus/student/about' : '/abacus/teacher/about';
  const studentReportsHref =
    portalRole === 'teacher' ? '/abacus/teacher/students' : undefined;
  const myReportsHref =
    portalRole === 'student' ? '/abacus/student/results' : undefined;

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You can sign back in anytime on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await signOut();
            router.replace('/login' as Href);
          })();
        },
      },
    ]);
  };

  const infoRows: { label: string; value: string }[] = [
    { label: 'Assigned up to', value: ceilingLabel },
    ...(accessLabel && accessLabel !== ceilingLabel
      ? [{ label: 'Unlocked', value: accessLabel }]
      : []),
    ...(profile.user.className
      ? [{ label: 'Class', value: String(profile.user.className) }]
      : []),
    ...(profile.school?.schoolCode
      ? [{ label: 'School code', value: profile.school.schoolCode }]
      : []),
    ...(profile.school?.place ? [{ label: 'Location', value: profile.school.place }] : []),
    ...(profile.user.phone ? [{ label: 'Phone', value: profile.user.phone }] : []),
  ];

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
              {profile.school?.name ? <Text style={styles.meta}>{profile.school.name}</Text> : null}
              <View style={styles.roleBadge}>
                <Text style={styles.roleBadgeText}>{caption}</Text>
              </View>
            </View>
          </View>

          {infoRows.length > 0 ? (
            <View style={styles.infoCard}>
              {infoRows.map((row, index) => (
                <View
                  key={row.label}
                  style={[styles.infoRow, index === infoRows.length - 1 ? styles.infoRowLast : null]}
                >
                  <Text style={styles.infoLabel}>{row.label}</Text>
                  <Text style={styles.infoValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.menuCard}>
            {hasViswam ? (
              <AccountMenuRow
                icon="school-outline"
                label="Viswam LMS"
                subtitle="Return to your main school portal"
                onPress={() => goToViswam()}
              />
            ) : null}
            <AccountMenuRow
              icon="key-outline"
              label="Update password"
              subtitle="Change your Abacus login password"
              onPress={() => setPasswordOpen(true)}
            />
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
                label="My Reports"
                subtitle="Your practice and assessment scores"
                onPress={() => router.push(withFromAccount(myReportsHref) as Href)}
              />
            ) : null}
            <AccountMenuRow
              icon="book-outline"
              label="About Abacus"
              subtitle="Study guide and soroban basics"
              onPress={() => router.push(aboutHref as Href)}
            />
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
        {passwordOpen ? (
          <AbacusChangePasswordSection variant={isDark ? 'dark' : 'light'} />
        ) : null}
      </AccountActionSheet>
    </>
  );
}
