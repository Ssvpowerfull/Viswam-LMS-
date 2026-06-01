import { Text, StyleSheet } from 'react-native';
import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminModuleGrid } from '@/src/components/SuperAdminModuleGrid';
import { colors, spacing } from '@/src/theme';

export default function SuperAdminSettings() {
  return (
    <SuperAdminScreenShell title="System settings" subtitle="Shortcuts and platform modules">
      <Text style={styles.body}>
        Open any module below to manage products, schools, content, OTT, periods, and calendar from
        this app.
      </Text>
      <SuperAdminModuleGrid hideDashboard />
    </SuperAdminScreenShell>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.md, fontSize: 14, color: colors.textMuted, lineHeight: 22 },
});
