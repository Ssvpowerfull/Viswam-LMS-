import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { useAuth } from '@/src/lib/auth';
import { colors, radius, spacing } from '@/src/theme';

export default function AdminProfile() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader title="Account" subtitle={user?.email} />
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
  logout: {
    margin: spacing.md,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: 'rgba(239,68,68,0.15)',
    alignItems: 'center',
  },
  logoutText: { color: colors.danger, fontWeight: '700' },
});
