import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminCalendarManager } from '@/src/components/super-admin/SuperAdminCalendarManager';

export default function SuperAdminCalendarScreen() {
  return (
    <SuperAdminNativeScreen title="School calendar" subtitle="Events and academic milestones">
      <SuperAdminCalendarManager />
    </SuperAdminNativeScreen>
  );
}
