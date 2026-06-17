import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { getOfflineFile } from '@/src/lib/ott-offline';
import { normalizeOttAccountId, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import { useAuth } from '@/src/lib/auth';
import { LoadingView } from '@/src/components/LoadingView';

/** Deep link to offline video if downloaded; otherwise browse tab. */
export default function StudentWatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const offlineScope = useMemo(
    () => resolveOttOfflineScope('student', normalizeOttAccountId(user)),
    [user],
  );
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    void (async () => {
      const local = await getOfflineFile(String(id || ''), offlineScope);
      setChecking(false);
      if (!local) {
        router.replace('/student/ott');
      }
    })();
  }, [authLoading, id, offlineScope, router]);

  if (authLoading || checking) return <LoadingView label="Opening download…" />;

  return <OttNativeApp />;
}
