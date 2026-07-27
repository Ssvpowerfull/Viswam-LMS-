import { Pressable, StyleSheet, Text } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AbacusTeacherStudentReportsList } from '@/src/components/abacus/AbacusTeacherStudentReportsList';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAuth } from '@/src/lib/auth';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';
import { colors, spacing } from '@/src/theme';

export default function TeacherLmsAbacusStudents() {
  const router = useRouter();
  const { user } = useAuth();
  const { loading, profile, error } = useAbacusPortal();

  if (!showTeacherLmsAbacusFeatures(user)) {
    return <Redirect href="/teacher/learning-paths" />;
  }

  if (loading) return <LoadingView label="Loading students…" />;

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.errorWrap} edges={['top']}>
        <Text style={styles.error}>{error || 'Could not load students'}</Text>
      </SafeAreaView>
    );
  }

  const students = profile.students ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <AbacusTeacherStudentReportsList
        students={students}
        emptyMessage="Ask school admin to assign students to you (Teachers → Students)."
        header={
          <>
            <Pressable
              style={styles.backRow}
              onPress={() => router.push('/teacher/abacus')}
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={22} color={colors.accent} />
              <Text style={styles.backText}>Back to Abacus</Text>
            </Pressable>
            <Text style={styles.eyebrow}>Abacus</Text>
            <Text style={styles.title}>{isSchoolLogin ? 'School students' : 'My students'}</Text>
            <Text style={styles.sub}>
              Tap the report icon to open practice and assessment scores.
            </Text>
          </>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600', color: colors.accent },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.emerald,
    marginTop: spacing.sm,
  },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, marginTop: 4 },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
});
