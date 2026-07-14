import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminAiContentStudioManager } from '@/src/components/super-admin/SuperAdminAiContentStudioManager';

export default function SuperAdminAiContentStudioScreen() {
  return (
    <SuperAdminNativeScreen
      title="AI Content Studio"
      subtitle="Upload textbooks and generate book-grounded learning content"
      badge="Super Admin"
    >
      <SuperAdminAiContentStudioManager />
    </SuperAdminNativeScreen>
  );
}
