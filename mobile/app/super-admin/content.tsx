import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminContentStudioManager } from '@/src/components/super-admin/SuperAdminContentStudioManager';

export default function SuperAdminContentStudioScreen() {
  return (
    <SuperAdminNativeScreen
      title="Content studio"
      subtitle="Curriculum, classes, uploads, and learning paths"
    >
      <SuperAdminContentStudioManager />
    </SuperAdminNativeScreen>
  );
}
