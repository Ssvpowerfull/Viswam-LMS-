import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/src/lib/auth';
import { superAdminIsOwner } from '@/src/lib/super-admin-access';
import { ChangePasswordSection } from '@/src/components/ChangePasswordSection';
import { DsButton, DsCard, DsText, useTheme } from '@/src/design-system';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';

export default function SuperAdminAccountTab() {
  const { theme } = useTheme();
  const { user, signOut } = useAuth();
  const router = useRouter();

  const initials = (user?.fullName || 'SA')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SuperAdminPageShell title="Account" subtitle="Your session" badge="Super Admin">
      <ScrollView contentContainerStyle={styles.body}>
        <DsCard style={styles.profileCard}>
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: Colors.primary }]}>
              <DsText variant="h3" style={styles.avatarText}>
                {initials}
              </DsText>
            </View>
            <View style={styles.profileInfo}>
              <DsText variant="h3">{user?.fullName || 'Super Admin'}</DsText>
              <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
                {(user as { username?: string })?.username || user?.email || 'Super Admin'}
              </DsText>
              <View style={[styles.rolePill, { backgroundColor: theme.colors.successMuted }]}>
                <DsText variant="caption" color="success" style={{ fontWeight: '700' }}>
                  {superAdminIsOwner(user) ? 'Platform owner' : 'Super admin operator'}
                </DsText>
              </View>
            </View>
          </View>
        </DsCard>

        <ChangePasswordSection />

        <View style={{ marginTop: spacing['6'] }}>
          <DsButton
            label="Sign out"
            variant="danger"
            fullWidth
            icon="log-out-outline"
            onPress={async () => {
              await signOut();
              router.replace('/login');
            }}
          />
        </View>
      </ScrollView>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: layout.screenPadding,
  },
  profileCard: {
    marginBottom: spacing['6'],
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff' },
  profileInfo: { flex: 1, minWidth: 0 },
  rolePill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
});
