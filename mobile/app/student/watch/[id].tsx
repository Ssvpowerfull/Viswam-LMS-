import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { getOfflineFile } from '@/src/lib/ott-offline';
import { LoadingView } from '@/src/components/LoadingView';

/** Deep link to offline video if downloaded; otherwise browse tab. */
export default function StudentWatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    void (async () => {
      const local = await getOfflineFile(String(id || ''));
      setChecking(false);
      if (!local) {
        router.replace('/student/ott');
      }
    })();
  }, [id, router]);

  if (checking) return <LoadingView label="Opening download…" />;

  return <OttNativeApp />;
}
