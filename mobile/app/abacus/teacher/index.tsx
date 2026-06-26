import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { formatAbacusAccessDisplay } from '@/src/lib/abacus/access';
import { useAuth } from '@/src/lib/auth';
import { colors, radius, spacing } from '@/src/theme';
import { PHYSICAL_PRACTICE_LABEL } from '@/src/lib/abacus/practice-utils';

export default function AbacusTeacherOverview() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading dashboard…" />;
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
  const teacherCount = profile.stats?.teachers ?? teachers.length;

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AbacusPortalHeader
        portalRole="teacher"
        title={`Hello, ${profile.user.fullName}`}
        subtitle={profile.school?.name || (isSchoolLogin ? 'Abacus school portal' : 'Abacus teacher portal')}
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
          label={isSchoolLogin ? 'Students' : 'Students'}
          value={studentCount}
          hint={isSchoolLogin ? 'Entire school' : 'At or below your level'}
          icon="people-outline"
          accent="emerald"
        />
        <SaStatCard
          label="School"
          value={profile.school?.schoolCode || '—'}
          hint={profile.school?.name}
          icon="business-outline"
          accent="gold"
        />
      </View>

      <View style={styles.grid}>
        <SaStatCard
          label="Up to"
          value={formatAbacusAccessDisplay(
            profile.user.accessSummary,
            profile.user.category,
            profile.user.level,
          )}
          hint="Max assigned level"
          icon="layers-outline"
          accent="navy"
          valueSingleLine
          fullWidth
        />
      </View>

      <Text style={styles.section}>Quick access</Text>
      {isSchoolLogin ? (
        <Pressable style={styles.tile} onPress={() => router.push('/abacus/teacher/teachers')}>
          <Text style={styles.tileTitle}>School teachers</Text>
          <Text style={styles.tileSub}>{teacherCount} active teachers</Text>
        </Pressable>
      ) : null}
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/teacher/students')}>
        <Text style={styles.tileTitle}>{isSchoolLogin ? 'School students' : 'My students'}</Text>
        <Text style={styles.tileSub}>{studentCount} students</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/teacher/tool')}>
        <Text style={styles.tileTitle}>Teacher tool</Text>
        <Text style={styles.tileSub}>Calculator & sample problems</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/teacher/practice')}>
        <Text style={styles.tileTitle}>Digital practice</Text>
        <Text style={styles.tileSub}>Try questions at your level</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/teacher/physical')}>
        <Text style={styles.tileTitle}>{PHYSICAL_PRACTICE_LABEL}</Text>
        <Text style={styles.tileSub}>Use your abacus, enter answers</Text>
      </Pressable>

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
  tile: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileTitle: { fontWeight: '700', color: colors.text, fontSize: 16 },
  tileSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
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
