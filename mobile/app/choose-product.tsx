import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuth } from '@/src/lib/auth';
import { resolvePostLoginPath } from '@/src/lib/product-access';
import { LoadingView } from '@/src/components/LoadingView';
import { useEffect, useState } from 'react';

/** Legacy route - always send users to their default dashboard. */
export default function ChooseProductScreen() {
  const { user, loading } = useAuth();
  const [dest, setDest] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    void resolvePostLoginPath(user).then(setDest);
  }, [user]);

  if (loading || (user && !dest)) return <LoadingView label="Loading…" />;
  if (!user) return <Redirect href="/home" />;
  return <Redirect href={dest as Href} />;
}
