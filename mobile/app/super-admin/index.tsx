import { WebAppScreen } from '@/src/components/WebAppScreen';

/** Super-admin home tab — full web command center. */
export default function SuperAdminHome() {
  return (
    <WebAppScreen
      webPath="/super-admin/dashboard"
      superAdminRestoreView="dashboard"
      showBack={false}
    />
  );
}
