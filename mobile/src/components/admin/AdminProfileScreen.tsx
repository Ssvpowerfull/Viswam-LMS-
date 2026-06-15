import { ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChangePasswordSection } from '@/src/components/ChangePasswordSection';
import { DsButton, DsText, useTheme } from '@/src/design-system';
import { useAuth } from '@/src/lib/auth';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminProfileScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const { theme } = useTheme();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <DsText variant="h1">Account</DsText>
        <DsText variant="body" color="muted">
          {user?.fullName || user?.email || user?.username || 'School admin'}
        </DsText>
        {user?.schoolName ? (
          <DsText variant="caption" color="muted">
            {user.schoolName}
          </DsText>
        ) : null}
        <ChangePasswordSection />
        <DsButton
          label="Sign out"
          variant="secondary"
          onPress={async () => {
            await signOut();
            router.replace('/login');
          }}
          style={styles.signOut}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['4'],
    paddingBottom: spacing['10'],
    gap: spacing['2'],
  },
  signOut: { marginTop: spacing['6'] },
});
