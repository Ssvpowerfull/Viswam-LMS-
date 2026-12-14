import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;
import type { Href } from 'expo-router';

import type { AuthUser } from '@/src/lib/api';
import { abacusHomePath } from '@/src/lib/product-access';
import { isAbacusProductRef } from '@/src/lib/school-abacus';
import { navigateToPathsProduct, type PathsAudience } from '@/src/lib/paths-navigation';

export function lmsAbacusHubPath(role: 'student' | 'teacher' | 'admin'): Href {
  return `/${role}/abacus` as Href;
}

export function navigateToAbacusHub(
  router: Router,
  role: 'student' | 'teacher' | 'admin',
  user?: AuthUser | null,
) {
  if (role === 'admin') {
    router.push('/admin/abacus' as Href);
    return;
  }
  router.push(abacusHomePath(role, user) as Href);
}

/** Open licensed program — Abacus opens the program hub for all LMS roles. */
export function navigateToLicensedProgram(
  router: Router,
  audience: PathsAudience | 'student',
  productCode: string,
  user?: AuthUser | null,
) {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (isAbacusProductRef(code)) {
    if (audience === 'teacher' || audience === 'student' || audience === 'admin') {
      navigateToAbacusHub(router, audience, user);
      return;
    }
    navigateToPathsProduct(router, audience, code);
    return;
  }

  navigateToPathsProduct(router, audience, code);
}

export function navigateToAbacusProduct(
  router: Router,
  role: 'student' | 'teacher',
  productCode?: string,
) {
  const code = String(productCode || 'ABACUS').trim();
  if (role === 'teacher') {
    navigateToPathsProduct(router, 'teacher', code);
    return;
  }
  navigateToPathsProduct(router, 'student', code);
}
