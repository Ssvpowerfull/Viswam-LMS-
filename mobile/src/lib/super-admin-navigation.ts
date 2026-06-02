type NavRouter = {
  push: (href: { pathname: string; params?: Record<string, string> }) => void;
  replace?: (href: { pathname: string; params?: Record<string, string> }) => void;
};

export type SuperAdminOttTab = 'upload' | 'restrictions' | 'catalog';

export type SuperAdminModuleTarget = {
  viewKey: string;
  nativePath: string;
  title: string;
};

const VIEW_TITLES: Record<string, string> = {
  dashboard: 'Command center',
  products: 'Products',
  admins: 'School management',
  abacus: 'Abacus',
  'subjects-and-content': 'Content studio',
  'viswam-ott-studio': 'Viswam OTT Studio',
  'viswam-ott-access': 'OTT school access',
  periods: 'Learning periods',
  calendar: 'School calendar',
  analytics: 'Analytics',
  subscriptions: 'Subscriptions',
  settings: 'System settings',
};

/** Native expo-router paths — no WebView. */
const NATIVE_MODULE_PATHS: Record<string, string> = {
  dashboard: '/super-admin/(tabs)',
  products: '/super-admin/products',
  admins: '/super-admin/schools',
  abacus: '/super-admin/abacus',
  'subjects-and-content': '/super-admin/content',
  'viswam-ott-studio': '/super-admin/ott-studio',
  'viswam-ott-access': '/super-admin/ott-access',
  periods: '/super-admin/periods',
  calendar: '/super-admin/calendar',
  analytics: '/super-admin/analytics',
  subscriptions: '/super-admin/subscriptions',
  settings: '/super-admin/settings',
};

export function resolveSuperAdminModuleTarget(viewKey: string): SuperAdminModuleTarget {
  const nativePath = NATIVE_MODULE_PATHS[viewKey] ?? '/super-admin/(tabs)';
  return {
    viewKey,
    nativePath,
    title: VIEW_TITLES[viewKey] ?? 'Super Admin',
  };
}

/** Open native super-admin screen (correct module, classical UI). */
export function openSuperAdminNativeModule(router: NavRouter, viewKey: string) {
  const target = resolveSuperAdminModuleTarget(viewKey);
  if (target.nativePath.includes('(tabs)')) {
    router.push({ pathname: target.nativePath as '/super-admin/(tabs)' });
    return;
  }
  router.push({ pathname: target.nativePath as never });
}

/** @deprecated Use openSuperAdminNativeModule */
export function openSuperAdminWebModule(router: NavRouter, viewKey: string) {
  openSuperAdminNativeModule(router, viewKey);
}

export function getSuperAdminModuleTitle(viewKey: string): string {
  return resolveSuperAdminModuleTarget(viewKey).title;
}
