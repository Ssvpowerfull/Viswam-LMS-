import { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';

/** Legacy deep links → native module screens. */
export default function SuperAdminWebModuleRedirect() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view: string }>();
  const viewKey = params.view || 'dashboard';

  useEffect(() => {
    openSuperAdminNativeModule(router, viewKey);
  }, [router, viewKey]);

  return <LoadingView label="Opening module…" />;
}
