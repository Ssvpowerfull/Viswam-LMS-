import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { AbacusQuickAccessTile } from '@/src/components/abacus/AbacusQuickAccessTile';
import { LoadingView } from '@/src/components/LoadingView';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/src/lib/abacus/access';
import { useAuth } from '@/src/lib/auth';
import { isLmsAbacusEmbed } from '@/src/lib/product-access';
import { colors, radius, spacing } from '@/src/theme';
import { PHYSICAL_PRACTICE_LABEL, TEACHER_TOOL_LABEL } from '@/src/lib/abacus/practice-utils';

export default function AbacusTeacherOverview() {
  const router = useRouter();
  const { signOut, user } = useAuth();
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading dashboard…" />;
  if (isLmsAbacusEmbed(user)) {
    return <Redirect href="/abacus/teacher/practice" />;
  }
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.error}>{error || 'Could not load profile'}</Text>
      </View>
    );
  }

  const students = profile.students ?? [];
  const teachers = profile.teachers ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;
  const studentCount = profile.stats?.students ?? students.length;
  const assignedCount = profile.stats?.assignedStudents ?? students.filter((s) => s.assigned).length;
  const teacherCount = profile.stats?.teachers ?? teachers.length;
  const displayName = isSchoolLogin
    ? profile.school?.name || profile.user.fullName
    : profile.user.fullName;

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AbacusPortalHeader
        portalRole="teacher"
        title={`Hello, ${displayName}`}
        subtitle={
          isSchoolLogin
            ? profile.school?.schoolCode
              ? `${profile.school.schoolCode} · School portal`
              : 'Abacus school portal'
            : profile.school?.name || 'Abacus teacher portal'
        }
        badge={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
        onLogout={() => void handleLogout()}
      />

      <View style={styles.grid}>
        {isSchoolLogin ? (
          <SaStatCard
            label="Teachers"
            value={teacherCount}
            hint="All staff"
            icon="people-outline"
            accent="navy"
          />
        ) : null}
        <SaStatCard
          label={isSchoolLogin ? 'Students' : 'My students'}
          value={studentCount}
          hint={isSchoolLogin ? 'Entire school' : 'Assigned to you'}
          icon="people-outline"
          accent="emerald"
        />
        <SaStatCard
          label="School"
          value={profile.school?.schoolCode || '-'}
          hint={profile.school?.name}
          icon="business-outline"
          accent="gold"
        />
      </View>

      <View style={styles.grid}>
        <SaStatCard
          label="Assigned up to"
          value={formatAbacusCeilingLabel(profile.user.category, profile.user.level)}
          hint="Category & level ceiling"
          icon="flag-outline"
          accent="gold"
        />
        <SaStatCard
          label="Unlocked"
          value={formatAbacusAccessDisplay(
            profile.user.accessSummary,
            profile.user.category,
            profile.user.level,
          )}
          hint="All prior levels in the Abacus flow"
          icon="layers-outline"
          accent="navy"
          valueSingleLine
          fullWidth
        />
      </View>

      <Text style={styles.section}>Quick access</Text>
      {isSchoolLogin ? (
        <AbacusQuickAccessTile
          title="School teachers"
          subtitle={`${teacherCount} active teachers`}
          onPress={() => router.push('/abacus/teacher/teachers')}
        />
      ) : null}
      <AbacusQuickAccessTile
        title="Student reports"
        subtitle={
          isSchoolLogin
            ? `${studentCount} students — tap report for scores`
            : `${studentCount} assigned — open practice reports`
        }
        icon="clipboard-outline"
        onPress={() => router.push('/abacus/teacher/students')}
      />
      <AbacusQuickAccessTile
        title={isSchoolLogin ? 'School students' : 'My students'}
        subtitle={
          isSchoolLogin
            ? `${studentCount} students`
            : `${studentCount} assigned`
        }
        icon="people-outline"
        onPress={() => router.push('/abacus/teacher/students')}
      />
      <AbacusQuickAccessTile
        title={TEACHER_TOOL_LABEL}
        subtitle="Calculator & sample problems"
        onPress={() => router.push('/abacus/teacher/tool')}
      />
      <AbacusQuickAccessTile
        title="Digital practice"
        subtitle="Try questions at your level"
        onPress={() => router.push('/abacus/teacher/practice')}
      />
      <AbacusQuickAccessTile
        title={PHYSICAL_PRACTICE_LABEL}
        subtitle="Use your abacus, enter answers"
        onPress={() => router.push('/abacus/teacher/physical')}
      />

      {students.slice(0, 3).map((s) => (
        <View key={s.id} style={styles.studentRow}>
          <Text style={styles.studentName}>{s.fullName}</Text>
          <Text style={styles.studentMeta}>{s.email}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger, textAlign: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  section: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  studentRow: {
    marginHorizontal: spacing.md,
    marginTop: 8,
    padding: spacing.md,
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.md,
  },
  studentName: { fontWeight: '600', color: colors.text },
  studentMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
