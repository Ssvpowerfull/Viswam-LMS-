import { Redirect, useRouter, type Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { PremiumAuthExperience } from '@/src/components/auth/PremiumAuthExperience';
import { roleHomePath, useAuth } from '@/src/lib/auth';
import { PRODUCT_NAME } from '@/src/lib/brand';

/** LoginScreen — premium sign-in (direct route / deep links). */
export default function LoginScreen() {
  const router = useRouter();
  const { user, loading, signIn } = useAuth();

  if (loading) {
    return <LoadingView label={`Starting ${PRODUCT_NAME}…`} />;
  }

  if (user) {
    return <Redirect href={roleHomePath(user.role, user) as Href} />;
  }

  return (
    <PremiumAuthExperience
      skipIntro
      showBackHome
      onBackHome={() => router.push('/home')}
      onSubmit={async (username, password) => {
        const result = await signIn(username, password);
        if (result.ok) {
          router.replace(roleHomePath(result.user?.role, result.user) as Href);
        }
        return result;
      }}
    />
  );
}
