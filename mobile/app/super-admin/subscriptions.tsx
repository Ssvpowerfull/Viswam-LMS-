import { SuperAdminWebModule } from '@/src/components/super-admin/SuperAdminWebModule';

export default function SuperAdminSubscriptionsScreen() {
  return (
    <SuperAdminWebModule
      viewKey="subscriptions"
      restoreView="subscriptions"
      title="Subscriptions"
      showBack
    />
  );
}
