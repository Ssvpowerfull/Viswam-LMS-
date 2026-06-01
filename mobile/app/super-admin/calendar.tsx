import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminCalendarManager } from '@/src/components/super-admin/SuperAdminCalendarManager';

export default function SuperAdminCalendar() {
  return (
    <SuperAdminScreenShell title="School calendar" subtitle="Events and milestones">
      <SuperAdminCalendarManager />
    </SuperAdminScreenShell>
  );
}
