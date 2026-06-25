import { useEffect, useRef, useState } from 'react';
import { Redirect, useRouter, type Href } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { PremiumAuthExperience } from '@/src/components/auth/PremiumAuthExperience';
import { resolvePostLoginPath, useAuth } from '@/src/lib/auth';
import { PRODUCT_NAME } from '@/src/lib/brand';

let introPlayedThisSession = false;

/** Home — cinematic logo intro that opens into sign-in. */
export default function HomeScreen() {
  const router = useRouter();
  const { user, loading, signIn } = useAuth();
  const skipIntro = useRef(introPlayedThisSession).current;
  const [dest, setDest] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setDest(null);
      return;
    }
    void resolvePostLoginPath(user).then(setDest);
  }, [user]);

  if (loading) {
    return <LoadingView label={`Starting ${PRODUCT_NAME}…`} />;
  }

  if (user && dest) {
    return <Redirect href={dest as Href} />;
  }

  if (user) {
    return <LoadingView label="Loading your dashboard…" />;
  }

  return (
    <PremiumAuthExperience
      skipIntro={skipIntro}
      onIntroFinished={() => {
        introPlayedThisSession = true;
      }}
      onSubmit={async (username, password) => {
        const result = await signIn(username, password);
        if (result.ok && result.user) {
          const path = await resolvePostLoginPath(result.user);
          router.replace(path as Href);
        }
        return result;
      }}
    />
  );
}
