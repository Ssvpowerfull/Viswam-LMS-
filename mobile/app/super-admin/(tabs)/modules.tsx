import { SuperAdminModuleGrid } from '@/src/components/super-admin/SuperAdminModuleGrid';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';

export default function SuperAdminModulesScreen() {
  return (
    <SuperAdminPageShell
      title="Modules"
      subtitle="Open any workspace - same as the web super-admin"
      badge="Super Admin"
    >
      <SuperAdminModuleGrid hideDashboard />
    </SuperAdminPageShell>
  );
}
