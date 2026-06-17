import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminQuotaRequestsManager } from '@/src/components/super-admin/SuperAdminQuotaRequestsManager';

export default function SuperAdminQuotaRequestsScreen() {
  return (
    <SuperAdminNativeScreen
      title="Requests"
      subtitle="Review school OTT quota reset requests"
      badge="OTT"
    >
      <SuperAdminQuotaRequestsManager />
    </SuperAdminNativeScreen>
  );
}
