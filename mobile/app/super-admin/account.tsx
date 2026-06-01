import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { useAuth } from '@/src/lib/auth';
import { API_BASE_URL } from '@/src/lib/api';
import { WEB_APP_URL } from '@/src/lib/web-app-url';
import { colors, radius, spacing } from '@/src/theme';

export default function SuperAdminAccount() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader title="Account" subtitle="Platform administrator" badge="Super Admin" />
      <View style={styles.card}>
        <Text style={styles.name}>{user?.fullName || 'Super Admin'}</Text>
        <Text style={styles.email}>{user?.email}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>API</Text>
        <Text style={styles.value}>{API_BASE_URL.replace(/^https?:\/\//, '')}</Text>
        <Text style={[styles.label, { marginTop: 12 }]}>Web dashboard</Text>
        <Text style={styles.value}>{WEB_APP_URL.replace(/^https?:\/\//, '')}</Text>
      </View>
      <Pressable
        style={styles.logout}
        onPress={async () => {
          await signOut();
          router.replace('/login');
        }}
      >
        <Text style={styles.logoutText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: {
    margin: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { fontSize: 18, fontWeight: '700', color: colors.navy },
  email: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  label: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  value: { fontSize: 13, color: colors.text, marginTop: 4 },
  logout: {
    margin: spacing.md,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.emerald,
    alignItems: 'center',
  },
  logoutText: { color: colors.white, fontWeight: '700' },
});
