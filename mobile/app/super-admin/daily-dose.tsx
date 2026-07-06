import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminDailyDoseManager } from '@/src/components/super-admin/SuperAdminDailyDoseManager';

export default function SuperAdminDailyDoseScreen() {
  return (
    <SuperAdminNativeScreen
      title="Daily Dose"
      subtitle="Word a Day and Question of the Day for all schools"
      badge="Super Admin"
    >
      <SuperAdminDailyDoseManager />
    </SuperAdminNativeScreen>
  );
}
