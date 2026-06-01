import { ScrollView, StyleSheet, Text } from 'react-native';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { SuperAdminModuleGrid } from '@/src/components/SuperAdminModuleGrid';
import { colors, spacing } from '@/src/theme';

export default function SuperAdminModulesScreen() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title="All modules"
        subtitle="Overview · Content · Insights · System"
        badge="Super Admin"
      />
      <Text style={styles.hint}>
        Tap any module — opens the full web app (same as viswam-lms-frontend.vercel.app).
      </Text>
      <SuperAdminModuleGrid />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  hint: {
    fontSize: 12,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
});
