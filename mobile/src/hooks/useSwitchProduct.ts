import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/src/lib/auth';
import {
  abacusHomePath,
  hasAbacusAccess,
  hasViswamAccess,
  viswamHomePath,
} from '@/src/lib/product-access';

export function useAbacusPortalNav() {
  const router = useRouter();
  const { user } = useAuth();
  const hasAbacus = hasAbacusAccess(user);
  const hasViswam = hasViswamAccess(user);

  const goToAbacus = () => {
    router.push(abacusHomePath(user?.role, user) as Href);
  };

  const goToViswam = () => {
    router.push(viswamHomePath(user?.role) as Href);
  };

  return { hasAbacus, hasViswam, goToAbacus, goToViswam };
}

/** @deprecated Use useAbacusPortalNav */
export function useSwitchProduct() {
  const nav = useAbacusPortalNav();
  return {
    canSwitch: nav.hasAbacus && nav.hasViswam,
    goToChooser: nav.goToAbacus,
  };
}
