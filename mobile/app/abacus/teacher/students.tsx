import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { colors, radius, spacing } from '@/src/theme';

export default function AbacusTeacherStudents() {
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading students…" />;
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.error}>{error || 'Could not load students'}</Text>
      </View>
    );
  }

  const students = profile.students ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title={isSchoolLogin ? 'School students' : 'My students'}
        subtitle={
          isSchoolLogin
            ? profile.school?.name || 'All students at your school'
            : `Up to ${profile.user.category} · ${profile.user.level}`
        }
        badge={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
      />
      <View style={styles.body}>
        {!students.length ? (
          <Text style={styles.empty}>
            {isSchoolLogin ? 'No students at this school yet.' : 'No students assigned yet.'}
          </Text>
        ) : (
          students.map((s) => (
            <View key={s.id} style={styles.row}>
              <Text style={styles.name}>{s.fullName}</Text>
              <Text style={styles.email}>{s.email}</Text>
              <Text style={styles.badge}>
                {s.className ? `Class ${s.className}` : s.level} · {s.category}
              </Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger },
  body: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  name: { fontWeight: '700', color: colors.text, fontSize: 15 },
  email: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badge: { fontSize: 11, color: colors.emerald, fontWeight: '600', marginTop: 4 },
});
