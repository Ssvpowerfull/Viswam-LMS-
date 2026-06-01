import { useLocalSearchParams } from 'expo-router';
import { WebAppScreen } from '@/src/components/WebAppScreen';
import { resolveSuperAdminWebModule } from '@/src/lib/web-routes';

/** Full web super-admin module (same UI as viswam-lms-frontend.vercel.app). */
export default function SuperAdminWebModuleScreen() {
  const { view } = useLocalSearchParams<{ view: string }>();
  const mod = resolveSuperAdminWebModule(view || 'dashboard');

  return (
    <WebAppScreen
      webPath={mod.webPath}
      superAdminRestoreView={mod.restoreView}
      showBack
    />
  );
}
