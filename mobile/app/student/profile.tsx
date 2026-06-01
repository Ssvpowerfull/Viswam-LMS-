import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { useAuth } from '@/src/lib/auth';
import { API_BASE_URL } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

export default function StudentProfile() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  const logout = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader title="Account" subtitle={user?.email} badge={user?.role || 'User'} />

      <View style={styles.card}>
        <Text style={styles.label}>Name</Text>
        <Text style={styles.value}>{user?.fullName || '—'}</Text>
        <Text style={styles.label}>Role</Text>
        <Text style={styles.value}>{user?.role || '—'}</Text>
        <Text style={styles.label}>API server</Text>
        <Text style={styles.valueSmall}>{API_BASE_URL}</Text>
      </View>

      <Pressable style={styles.logout} onPress={logout}>
        <Text style={styles.logoutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: {
    margin: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  label: { color: colors.textMuted, fontSize: 12, marginTop: 8 },
  value: { color: colors.text, fontSize: 16, fontWeight: '600' },
  valueSmall: { color: colors.textMuted, fontSize: 11 },
  logout: {
    margin: spacing.md,
    backgroundColor: 'rgba(239,68,68,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
    borderRadius: radius.md,
    padding: 16,
    alignItems: 'center',
  },
  logoutText: { color: colors.danger, fontWeight: '700' },
});
