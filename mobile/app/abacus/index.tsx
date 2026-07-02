import { Redirect } from 'expo-router';
import type { Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { abacusHomePath, useAuth } from '@/src/lib/auth';
import { getAvailableProducts, isLmsAbacusEmbed } from '@/src/lib/product-access';

export default function AbacusIndex() {
  const { user, loading } = useAuth();

  if (loading) return <LoadingView label="Loading Abacus…" />;
  if (!user) return <Redirect href="/home" />;
  if (!getAvailableProducts(user).abacus) return <Redirect href="/home" />;
  if (isLmsAbacusEmbed(user)) {
    return <Redirect href={abacusHomePath(user.role, user) as Href} />;
  }

  return <Redirect href={abacusHomePath(user.role, user) as Href} />;
}
