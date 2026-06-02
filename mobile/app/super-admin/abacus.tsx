import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminAbacusManager } from '@/src/components/abacus/SuperAdminAbacusManager';

export default function SuperAdminAbacusScreen() {
  return (
    <SuperAdminNativeScreen title="Abacus" subtitle="Schools, teachers, students, and catalog">
      <SuperAdminAbacusManager />
    </SuperAdminNativeScreen>
  );
}
