import { Redirect, useRouter, type Href } from 'expo-router';
import { useRef } from 'react';
import { LoadingView } from '@/src/components/LoadingView';
import { PremiumAuthExperience } from '@/src/components/auth/PremiumAuthExperience';
import { roleHomePath, useAuth } from '@/src/lib/auth';
import { PRODUCT_NAME } from '@/src/lib/brand';

let introPlayedThisSession = false;

/** Home — cinematic logo intro that opens into sign-in. */
export default function HomeScreen() {
  const router = useRouter();
  const { user, loading, signIn } = useAuth();
  const skipIntro = useRef(introPlayedThisSession).current;

  if (loading) {
    return <LoadingView label={`Starting ${PRODUCT_NAME}…`} />;
  }

  if (user) {
    return <Redirect href={roleHomePath(user.role, user) as Href} />;
  }

  return (
    <PremiumAuthExperience
      skipIntro={skipIntro}
      onIntroFinished={() => {
        introPlayedThisSession = true;
      }}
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
