import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { roleHomePath, useAuth } from '@/src/lib/auth';

export default function Index() {
  const { user, loading } = useAuth();

  if (loading) return <LoadingView label="Starting VISWAM LMS…" />;
  if (!user) return <Redirect href="/login" />;
  return <Redirect href={roleHomePath(user.role, user) as Href} />;
}
