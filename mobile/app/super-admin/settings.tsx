import { SuperAdminWebModule } from '@/src/components/super-admin/SuperAdminWebModule';

export default function SuperAdminSettingsScreen() {
  return (
    <SuperAdminWebModule viewKey="settings" restoreView="settings" title="System settings" showBack />
  );
}
