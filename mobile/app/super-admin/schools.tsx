import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminSchoolsManager } from '@/src/components/super-admin/SuperAdminSchoolsManager';

export default function SuperAdminSchoolsScreen() {
  return (
    <SuperAdminNativeScreen
      title="School management"
      subtitle="Schools, admins, and access"
    >
      <SuperAdminSchoolsManager />
    </SuperAdminNativeScreen>
  );
}
