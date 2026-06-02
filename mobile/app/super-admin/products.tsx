import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminProductsManager } from '@/src/components/super-admin/SuperAdminProductsManager';

export default function SuperAdminProductsScreen() {
  return (
    <SuperAdminNativeScreen
      title="Products"
      subtitle="Learning products schools subscribe to"
    >
      <SuperAdminProductsManager />
    </SuperAdminNativeScreen>
  );
}
