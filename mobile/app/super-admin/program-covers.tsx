import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminProgramCoversManager } from '@/src/components/super-admin/SuperAdminProgramCoversManager';

export default function SuperAdminProgramCoversScreen() {
  return (
    <SuperAdminNativeScreen
      title="Program covers"
      subtitle="Artwork shown throughout My Programs"
    >
      <SuperAdminProgramCoversManager />
    </SuperAdminNativeScreen>
  );
}
