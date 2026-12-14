import { LoadErrorView } from '@/src/components/LoadErrorView';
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
  const [openError, setOpenError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    setChecking(true);
    setOpenError('');
    void (async () => {
      try {
        const local = await getOfflineFile(String(id || ''), offlineScope);
        if (!local) router.replace('/student/ott');
      } catch {
        // a storage/index error used to leave "Opening download…" up forever (HUI-S04)
        setOpenError('Could not open this download from device storage.');
      } finally {
        setChecking(false);
      }
    })();
  }, [authLoading, id, offlineScope, router, attempt]);

  if (authLoading || checking) return <LoadingView label="Opening download…" />;
  if (openError) return <LoadErrorView message={openError} onRetry={() => setAttempt((n) => n + 1)} />;

  return <OttNativeApp />;
}
