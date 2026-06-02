import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminOttStudioManager } from '@/src/components/super-admin/SuperAdminOttStudioManager';

export default function SuperAdminOttStudioScreen() {
  return (
    <SuperAdminNativeScreen
      title="Viswam OTT Studio"
      subtitle="Upload videos and manage the streaming catalog"
      badge="OTT"
    >
      <SuperAdminOttStudioManager />
    </SuperAdminNativeScreen>
  );
}
