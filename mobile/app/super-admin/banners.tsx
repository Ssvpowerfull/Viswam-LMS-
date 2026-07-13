import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminBannerManager } from '@/src/components/super-admin/SuperAdminBannerManager';

export default function SuperAdminBannersScreen() {
  return (
    <SuperAdminNativeScreen
      title="Home banners"
      subtitle="Carousel slides on school admin and teacher home screens"
      badge="Super Admin"
    >
      <SuperAdminBannerManager />
    </SuperAdminNativeScreen>
  );
}
