import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminSubscriptionsManager } from '@/src/components/super-admin/SuperAdminSubscriptionsManager';

export default function SuperAdminSubscriptionsScreen() {
  return (
    <SuperAdminNativeScreen
      title="Subscriptions"
      subtitle="Live Razorpay payments and recurring plans"
      badge="Super Admin"
    >
      <SuperAdminSubscriptionsManager />
    </SuperAdminNativeScreen>
  );
}
