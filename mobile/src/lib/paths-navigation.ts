import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

import type { OttAudience } from '@/src/lib/ott-api';

/** User-facing tab & screen title (programs browse). */
export const MY_CLASSES_LABEL = 'My Programs';

export type PathsAudience = Extract<OttAudience, 'admin' | 'teacher' | 'student'> | 'super-admin';

/** My Programs tab - full programs browse (always use for tab bar). */
export function pathsScreenPath(audience: PathsAudience): string {
  if (audience === 'admin') return '/admin/learning-paths';
  if (audience === 'teacher') return '/teacher/learning-paths';
  if (audience === 'student') return '/student/learn';
  return '/super-admin/paths';
}

/** Home-tab stack - drill-down without switching away from Home/Dashboard tab. */
export function homePathsScreenPath(audience: Extract<OttAudience, 'admin' | 'teacher'>): string {
  if (audience === 'admin') return '/admin/(home)/paths';
  return '/teacher/(home)/paths';
}

/** Open My Classes tab at programs root (clears drill-down state). */
export function openPathsBrowse(router: Router, audience: PathsAudience) {
  // navigate (not replace): REPLACE is a stack action and is dropped when
  // dispatched from the Home tab's nested stack toward a sibling tab route.
  router.navigate({
    pathname: pathsScreenPath(audience),
    params: {},
  } as never);
}

/** From Home/Dashboard - open content while keeping Home tab active when possible. */
export function navigateToPathsContent(
  router: Router,
  audience: PathsAudience,
  contentId: string,
  productCode?: string,
) {
  const id = String(contentId || '').trim();
  if (!id) return;

  const code = String(productCode || '').trim();
  const params = code ? { contentId: id, productCode: code } : { contentId: id };

  if (audience === 'admin' || audience === 'teacher') {
    router.push({
      pathname: homePathsScreenPath(audience),
      params,
    } as never);
    return;
  }

  router.push({
    pathname: pathsScreenPath(audience),
    params,
  } as never);
}

/** From Home/Dashboard - open product drill-down (dynamic product navigation). */
export function navigateToPathsProduct(router: Router, audience: PathsAudience, productCode: string) {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (audience === 'admin' || audience === 'teacher') {
    router.push({
      pathname: homePathsScreenPath(audience),
      params: { productCode: code },
    } as never);
    return;
  }

  router.push({
    pathname: pathsScreenPath(audience),
    params: { productCode: code },
  } as never);
}
