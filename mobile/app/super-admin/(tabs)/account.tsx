import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/src/lib/auth';
import { API_BASE_URL } from '@/src/lib/api';
import { WEB_APP_URL } from '@/src/lib/web-app-url';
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
    <SuperAdminPageShell title="Account" subtitle="Session & environment" badge="Super Admin">
      <View style={styles.body}>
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
                {user?.email}
              </DsText>
              <View style={[styles.rolePill, { backgroundColor: theme.colors.successMuted }]}>
                <DsText variant="caption" color="success" style={{ fontWeight: '700' }}>
                  Platform owner
                </DsText>
              </View>
            </View>
          </View>
        </DsCard>

        <DsText variant="label" color="muted" style={styles.sectionLabel}>
          CONNECTION
        </DsText>
        <DsCard elevated={false}>
          <View style={styles.infoRow}>
            <Ionicons name="server-outline" size={20} color={Colors.primary} />
            <View style={styles.infoText}>
              <DsText variant="caption" color="muted">
                API server
              </DsText>
              <DsText variant="body" style={{ marginTop: 2 }}>
                {API_BASE_URL.replace(/^https?:\/\//, '')}
              </DsText>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.infoRow}>
            <Ionicons name="globe-outline" size={20} color={Colors.primary} />
            <View style={styles.infoText}>
              <DsText variant="caption" color="muted">
                Web dashboard
              </DsText>
              <DsText variant="body" style={{ marginTop: 2 }}>
                {WEB_APP_URL.replace(/^https?:\/\//, '')}
              </DsText>
            </View>
          </View>
        </DsCard>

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
      </View>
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
  sectionLabel: {
    marginBottom: spacing['2'],
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  infoText: { flex: 1 },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing['4'],
  },
});
