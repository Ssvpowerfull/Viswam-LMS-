import { Pressable, StyleSheet, Text } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AbacusTeacherStudentReportsList } from '@/src/components/abacus/AbacusTeacherStudentReportsList';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { useAuth } from '@/src/lib/auth';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';
import { spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export default function TeacherLmsAbacusReports() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  const { user } = useAuth();
  const { colors: c } = useAppAppearance();
  const { loading, profile, error } = useAbacusPortal();

  if (!showTeacherLmsAbacusFeatures(user)) {
    return <Redirect href="/teacher/learning-paths" />;
  }

  if (loading) return <LoadingView label="Loading reports…" />;

  if (error || !profile) {
    return (
      <SafeAreaView style={[styles.errorWrap, { backgroundColor: c.bg }]} edges={['top']}>
        <Text style={{ color: c.danger }}>{error || 'Could not load reports'}</Text>
      </SafeAreaView>
    );
  }

  const students = profile.students ?? [];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <AbacusTeacherStudentReportsList
        students={students}
        autoExpandFirstWithResults
        emptyMessage="Ask school admin to assign students to you (Teachers → Students)."
        header={
          <>
            <Pressable
              style={styles.backRow}
              onPress={() =>
                router.push(fromAccount ? '/teacher/profile' : '/teacher/abacus')
              }
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={22} color={c.accent} />
              <Text style={[styles.backText, { color: c.accent }]}>
                {fromAccount ? 'Back to Account' : 'Back to Abacus'}
              </Text>
            </Pressable>
            <Text style={[styles.eyebrow, { color: c.accent }]}>Abacus</Text>
            <Text style={[styles.title, { color: c.text }]}>Student reports</Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>
              Tap the report icon on a student to open practice and assessment scores.
            </Text>
          </>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600' },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  title: { fontSize: 26, fontWeight: '800', marginTop: 4 },
  sub: { fontSize: 13, marginTop: 4, marginBottom: spacing.md },
});
