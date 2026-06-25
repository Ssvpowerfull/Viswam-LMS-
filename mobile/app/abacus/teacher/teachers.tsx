import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { colors, radius, spacing } from '@/src/theme';

export default function AbacusSchoolTeachers() {
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading teachers…" />;
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.error}>{error || 'Could not load teachers'}</Text>
      </View>
    );
  }

  const teachers = profile.teachers ?? [];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title="School teachers"
        subtitle={profile.school?.name || 'All staff at your school'}
        badge="Abacus School"
      />
      <View style={styles.body}>
        {!teachers.length ? (
          <Text style={styles.empty}>No teachers yet.</Text>
        ) : (
          teachers.map((t) => (
            <View key={t.id} style={styles.row}>
              <Text style={styles.name}>{t.fullName}</Text>
              <Text style={styles.email}>{t.email}</Text>
              <Text style={styles.badge}>
                {t.category} · {t.level}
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
