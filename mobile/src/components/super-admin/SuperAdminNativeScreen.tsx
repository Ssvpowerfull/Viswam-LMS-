import type { ReactNode, RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ScrollView } from 'react-native';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
  scrollRef?: RefObject<ScrollView | null>;
};

/** Native super-admin module - classical shell, no WebView. */
export function SuperAdminNativeScreen({ title, subtitle, badge, children, scrollRef }: Props) {
  return (
    <SuperAdminPageShell
      title={title}
      subtitle={subtitle}
      badge={badge}
      showBack
      scrollProps={scrollRef ? { ref: scrollRef } : undefined}
    >
      <View style={styles.body}>{children}</View>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing['4'],
  },
});
