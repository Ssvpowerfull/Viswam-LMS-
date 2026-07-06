import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { LoadingView } from '@/src/components/LoadingView';
import { resolvePostLoginPath, useAuth } from '@/src/lib/auth';
import { PRODUCT_NAME } from '@/src/lib/brand';
import { listOfflineFiles } from '@/src/lib/ott-offline';
import { normalizeOttAccountId, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import { isDeviceOnline } from '@/src/lib/network-status';
import { formatWelcomeGreeting } from '@/src/lib/time-greeting';

export default function Index() {
  const { user, loading } = useAuth();
  const [destination, setDestination] = useState<Href | null>(null);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      setDestination('/home');
      return;
    }

    void (async () => {
      let href = (await resolvePostLoginPath(user)) as Href;

      if (user.role === 'admin' || user.role === 'teacher') {
        const online = await isDeviceOnline();
        if (!online) {
          const scope = resolveOttOfflineScope(
            user.role === 'admin' ? 'admin' : 'teacher',
            normalizeOttAccountId(user),
          );
          const local = await listOfflineFiles(scope);
          if (local.length > 0) {
            href = (user.role === 'admin' ? '/admin/downloads' : '/teacher/downloads') as Href;
          }
        }
      }

      setDestination(href);
    })();
  }, [loading, user]);

  if (loading || (user && destination === null)) {
    const firstName = user?.fullName?.trim().split(/\s+/)[0];
    const label = user
      ? firstName
        ? `${formatWelcomeGreeting(firstName)}…`
        : 'Restoring your session…'
      : `Starting ${PRODUCT_NAME}…`;
    return <LoadingView label={label} variant={user ? 'dark' : 'light'} />;
  }
  if (!user) return <Redirect href="/home" />;
  return <Redirect href={destination!} />;
}
