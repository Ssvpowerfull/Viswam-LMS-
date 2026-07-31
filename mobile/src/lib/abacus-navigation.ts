import type { Router } from 'expo-router';
import type { Href } from 'expo-router';

import type { AuthUser } from '@/src/lib/api';
import { abacusHomePath } from '@/src/lib/product-access';
import { isAbacusProductRef } from '@/src/lib/school-abacus';
import { navigateToPathsProduct, type PathsAudience } from '@/src/lib/paths-navigation';

export function lmsAbacusHubPath(role: 'student' | 'teacher'): Href {
  return `/${role}/abacus` as Href;
}

export function navigateToAbacusHub(
  router: Router,
  role: 'student' | 'teacher',
  user?: AuthUser | null,
) {
  router.push(abacusHomePath(role, user) as Href);
}

/** Open licensed program - Abacus opens the program hub for teachers & students.
 * School admin stays in My Programs browse (no Abacus hub route). */
export function navigateToLicensedProgram(
  router: Router,
  audience: PathsAudience | 'student',
  productCode: string,
  user?: AuthUser | null,
) {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (isAbacusProductRef(code)) {
    if (audience === 'teacher') {
      navigateToAbacusHub(router, 'teacher', user);
      return;
    }
    if (audience === 'student') {
      navigateToAbacusHub(router, 'student', user);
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
