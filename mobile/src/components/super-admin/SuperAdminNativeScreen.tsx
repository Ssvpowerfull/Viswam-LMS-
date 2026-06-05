import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
};

/** Native super-admin module — classical shell, no WebView. */
export function SuperAdminNativeScreen({ title, subtitle, badge, children }: Props) {
  return (
    <SuperAdminPageShell title={title} subtitle={subtitle} badge={badge} showBack>
      <View>{children}</View>
    </SuperAdminPageShell>
  );
}
