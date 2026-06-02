import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminOttAccessManager } from '@/src/components/super-admin/SuperAdminOttAccessManager';

export default function SuperAdminOttAccessScreen() {
  return (
    <SuperAdminNativeScreen
      title="OTT school access"
      subtitle="Hide classes and videos per school"
      badge="OTT"
    >
      <SuperAdminOttAccessManager />
    </SuperAdminNativeScreen>
  );
}
