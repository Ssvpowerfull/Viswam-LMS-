import type { Href } from 'expo-router';

type NavRouter = {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: Href) => void;
};

export const SUPER_ADMIN_HOME_HREF = '/super-admin/(tabs)' as Href;

/** Pop stack or return to super-admin dashboard tab when there is no history. */
export function goBackOrSuperAdminHome(
  router: NavRouter,
  fallbackHref: Href = SUPER_ADMIN_HOME_HREF,
) {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallbackHref);
}
