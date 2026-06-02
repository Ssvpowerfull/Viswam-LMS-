import { SuperAdminWebModule } from '@/src/components/super-admin/SuperAdminWebModule';

/** Analytics — web charts until native charts ship. */
export default function SuperAdminAnalyticsScreen() {
  return (
    <SuperAdminWebModule viewKey="analytics" restoreView="analytics" title="Analytics" showBack />
  );
}
