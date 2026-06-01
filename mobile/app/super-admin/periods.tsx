import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminPeriodsManager } from '@/src/components/super-admin/SuperAdminPeriodsManager';

export default function SuperAdminPeriods() {
  return (
    <SuperAdminScreenShell
      title="Learning periods"
      subtitle="Product timetable and content assignment"
    >
      <SuperAdminPeriodsManager />
    </SuperAdminScreenShell>
  );
}
