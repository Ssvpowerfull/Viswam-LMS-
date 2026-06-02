import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';

type Props = { viewKey: string; label?: string };

/** Deep link → native super-admin module. */
export function SuperAdminModuleRedirect({ viewKey, label = 'Opening…' }: Props) {
  const router = useRouter();
  useEffect(() => {
    openSuperAdminNativeModule(router, viewKey);
  }, [router, viewKey]);
  return <LoadingView label={label} />;
}
