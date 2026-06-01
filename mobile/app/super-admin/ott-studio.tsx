import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminOttStudioManager } from '@/src/components/super-admin/SuperAdminOttStudioManager';

export default function SuperAdminOttStudio() {
  return (
    <SuperAdminScreenShell title="Viswam OTT studio" subtitle="Upload and manage streaming catalog">
      <SuperAdminOttStudioManager />
    </SuperAdminScreenShell>
  );
}
