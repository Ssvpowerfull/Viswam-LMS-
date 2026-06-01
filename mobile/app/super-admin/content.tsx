import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { SuperAdminContentStudioManager } from '@/src/components/super-admin/SuperAdminContentStudioManager';

export default function SuperAdminContentStudio() {
  return (
    <SuperAdminScreenShell
      title="Subject & content"
      subtitle="Curriculum, uploads, and learning paths — same as web Content studio"
      eyebrow="Content studio"
    >
      <SuperAdminContentStudioManager />
    </SuperAdminScreenShell>
  );
}
