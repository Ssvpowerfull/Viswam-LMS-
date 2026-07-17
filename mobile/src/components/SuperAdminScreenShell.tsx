import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SaPageHeader } from '@/src/components/super-admin/premium-ui';
import { goBackOrSuperAdminHome } from '@/src/lib/super-admin-back';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  children: ReactNode;
};

export function SuperAdminScreenShell({ title, subtitle, eyebrow, children }: Props) {
  const router = useRouter();

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Pressable onPress={() => goBackOrSuperAdminHome(router)} style={styles.back}>
        <Ionicons name="arrow-back" size={18} color={colors.emerald} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <SaPageHeader
        eyebrow={eyebrow || 'Super Admin'}
        title={title}
        subtitle={subtitle}
        badge="Live"
      />
      <View style={styles.body}>{children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 48 },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  backText: { color: colors.emerald, fontWeight: '700', fontSize: 15 },
  body: { paddingTop: spacing.sm },
});
