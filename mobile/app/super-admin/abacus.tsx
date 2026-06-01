import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminAbacusManager } from '@/src/components/abacus/SuperAdminAbacusManager';

export default function SuperAdminAbacus() {
  return (
    <SuperAdminScreenShell
      title="Abacus management"
      subtitle="Schools, teachers, students, and catalog"
      eyebrow="Abacus"
    >
      <SuperAdminAbacusManager />
    </SuperAdminScreenShell>
  );
}
