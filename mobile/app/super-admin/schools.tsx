import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminSchoolsManager } from '@/src/components/super-admin/SuperAdminSchoolsManager';

export default function SuperAdminSchools() {
  return (
    <SuperAdminScreenShell
      title="School management"
      subtitle="Tap a school for workspace — add, edit, assign products"
      eyebrow="Schools"
    >
      <SuperAdminSchoolsManager />
    </SuperAdminScreenShell>
  );
}
