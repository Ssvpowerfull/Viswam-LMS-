import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminProductsManager } from '@/src/components/super-admin/SuperAdminProductsManager';

export default function SuperAdminProducts() {
  return (
    <SuperAdminScreenShell
      title="Product catalog"
      subtitle="Create and edit learning products"
      eyebrow="Products"
    >
      <SuperAdminProductsManager />
    </SuperAdminScreenShell>
  );
}
