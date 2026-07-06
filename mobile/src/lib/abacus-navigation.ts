import type { Router } from 'expo-router';
import type { Href } from 'expo-router';

import { isAbacusProductRef } from '@/src/lib/school-abacus';
import { navigateToPathsProduct, type PathsAudience } from '@/src/lib/paths-navigation';

export function lmsAbacusHubPath(role: 'student' | 'teacher'): Href {
  return `/${role}/abacus` as Href;
}

export function navigateToAbacusHub(router: Router, role: 'student' | 'teacher') {
  router.push(lmsAbacusHubPath(role));
}

/** Open licensed program — Abacus opens the program hub for teachers & students. */
export function navigateToLicensedProgram(
  router: Router,
  audience: PathsAudience | 'student',
  productCode: string,
) {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (isAbacusProductRef(code)) {
    if (audience === 'teacher') {
      navigateToAbacusHub(router, 'teacher');
      return;
    }
    if (audience === 'student') {
      navigateToAbacusHub(router, 'student');
      return;
    }
    navigateToPathsProduct(router, audience, code);
    return;
  }

  if (audience === 'student') {
    router.push('/student/learn' as Href);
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
  router.push('/student/learn' as Href);
}
