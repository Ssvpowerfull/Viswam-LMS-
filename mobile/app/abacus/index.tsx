import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { isAbacusUser } from '@/src/lib/abacus-auth';
import { abacusHomePath, useAuth } from '@/src/lib/auth';

export default function AbacusIndex() {
  const { user, loading } = useAuth();

  if (loading) return <LoadingView label="Loading Abacus…" />;
  if (!user) return <Redirect href="/login" />;
  if (!isAbacusUser(user)) return <Redirect href="/login" />;

  return <Redirect href={abacusHomePath(user.role) as Href} />;
}
