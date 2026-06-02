import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DsButton, DsText, useTheme } from '@/src/design-system';
import { useAuth } from '@/src/lib/auth';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminProfileScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const { theme } = useTheme();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <DsText variant="h1">Account</DsText>
        <DsText variant="body" color="muted">
          {user?.fullName || user?.email || 'School admin'}
        </DsText>
        {user?.schoolName ? (
          <DsText variant="caption" color="muted">
            {user.schoolName}
          </DsText>
        ) : null}
      </View>
      <DsButton
        label="Sign out"
        variant="secondary"
        onPress={async () => {
          await signOut();
          router.replace('/login');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: layout.screenPadding },
  header: { paddingTop: spacing['4'], paddingBottom: spacing['8'], gap: 6 },
});
