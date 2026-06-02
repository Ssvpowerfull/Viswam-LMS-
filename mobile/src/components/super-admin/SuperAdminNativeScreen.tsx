import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
};

/** Native super-admin module — classical shell, no WebView. */
export function SuperAdminNativeScreen({ title, subtitle, badge, children }: Props) {
  const router = useRouter();

  return (
    <SuperAdminPageShell title={title} subtitle={subtitle} badge={badge}>
      <Pressable
        onPress={() => router.back()}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="arrow-back" size={20} color={Colors.primary} />
      </Pressable>
      <View style={styles.body}>{children}</View>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  back: {
    marginLeft: layout.screenPadding,
    marginBottom: spacing['2'],
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  body: {
    flex: 1,
  },
});
