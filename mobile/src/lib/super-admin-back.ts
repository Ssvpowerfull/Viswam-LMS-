import type { Href } from 'expo-router';

type NavRouter = {
  canGoBack: () => boolean;
  back: () => void;
  replace: (href: Href) => void;
  navigate?: (href: Href) => void;
};

export const SUPER_ADMIN_HOME_HREF = '/super-admin/(tabs)' as Href;

/** Pop stack or return to super-admin dashboard tab when there is no history. */
export function goBackOrSuperAdminHome(
  router: NavRouter,
  fallbackHref: Href = SUPER_ADMIN_HOME_HREF,
) {
  try {
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {
    /* fall through to home */
  }

  try {
    router.replace(fallbackHref);
    return;
  } catch {
    /* try navigate on older expo-router builds */
  }

  router.navigate?.(fallbackHref);
}
