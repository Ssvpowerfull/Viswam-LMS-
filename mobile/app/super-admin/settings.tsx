import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminAppReleaseManager } from '@/src/components/super-admin/SuperAdminAppReleaseManager';

export default function SuperAdminSettingsScreen() {
  return (
    <SuperAdminNativeScreen
      title="App updates"
      subtitle="Force users to install the latest APK or desktop build"
      badge="Super Admin"
    >
      <SuperAdminAppReleaseManager />
    </SuperAdminNativeScreen>
  );
}
