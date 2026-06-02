import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminPeriodsManager } from '@/src/components/super-admin/SuperAdminPeriodsManager';

export default function SuperAdminPeriodsScreen() {
  return (
    <SuperAdminNativeScreen
      title="Learning periods"
      subtitle="Product-wide period timetable and content"
    >
      <SuperAdminPeriodsManager />
    </SuperAdminNativeScreen>
  );
}
