import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminExamsManager } from '@/src/components/super-admin/SuperAdminExamsManager';

export default function SuperAdminExamsScreen() {
  return (
    <SuperAdminNativeScreen
      title="Exam management"
      subtitle="Browse exams, add questions, and manage assignments"
      badge="Exams"
    >
      <SuperAdminExamsManager />
    </SuperAdminNativeScreen>
  );
}
