import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { roleHomePath, useAuth } from '@/src/lib/auth';
import { PRODUCT_NAME } from '@/src/lib/brand';

export default function Index() {
  const { user, loading } = useAuth();

  if (loading) return <LoadingView label={`Starting ${PRODUCT_NAME}…`} />;
  if (!user) return <Redirect href="/home" />;
  return <Redirect href={roleHomePath(user.role, user) as Href} />;
}
