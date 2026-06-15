import { SuperAdminOperatorsManager } from '@/src/components/super-admin/SuperAdminOperatorsManager';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';

export default function SuperAdminOperatorsScreen() {
  return (
    <SuperAdminPageShell
      title="Super admin team"
      subtitle="Create operators and assign which modules they can open"
      badge="Owner only"
    >
      <SuperAdminOperatorsManager />
    </SuperAdminPageShell>
  );
}
