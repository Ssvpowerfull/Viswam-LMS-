import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { useAuth } from '@/src/lib/auth';
import { colors, radius, spacing } from '@/src/theme';

export default function TeacherHome() {
  const { user, signOut } = useAuth();
  const router = useRouter();

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader
        title={user?.fullName || 'Teacher'}
        subtitle="Use the web dashboard for full timetable & class tools"
        badge="Teacher"
      />
      <Text style={styles.note}>
        Teacher mobile view is a lightweight companion. Open the web app for assignments, diary,
        and subject content editing.
      </Text>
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
  note: { color: colors.textMuted, padding: spacing.md, lineHeight: 22 },
  logout: {
    margin: spacing.md,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoutText: { color: colors.emerald, fontWeight: '700' },
});
