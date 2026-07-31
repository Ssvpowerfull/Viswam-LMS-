import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { AbacusTeacherStudentReportsList } from '@/src/components/abacus/AbacusTeacherStudentReportsList';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export default function AbacusTeacherStudents() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  const { colors: c } = useAppAppearance();
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading students…" />;
  if (error || !profile) {
    return (
      <View style={[styles.errorWrap, { backgroundColor: c.bg }]}>
        <Text style={{ color: c.danger }}>{error || 'Could not load students'}</Text>
      </View>
    );
  }

  const students = profile.students ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <AbacusTeacherStudentReportsList
        students={students}
        emptyMessage={
          isSchoolLogin
            ? 'No students at this school yet.'
            : 'Ask school admin to assign students to you (Teachers → Students).'
        }
        header={
          <PremiumHeader
            title={isSchoolLogin ? 'School students' : 'My students'}
            subtitle={
              isSchoolLogin
                ? profile.school?.name || 'All students at your school'
                : `${students.length} assigned — tap report icon for scores`
            }
            badge={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
            onBack={
              fromAccount
                ? () => router.replace('/abacus/teacher/profile')
                : () => {
                    if (router.canGoBack()) router.back();
                    else router.replace('/abacus/teacher');
                  }
            }
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
});
