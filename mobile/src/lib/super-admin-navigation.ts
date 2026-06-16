import { SUPER_ADMIN_MODULES } from '@/src/lib/super-admin-modules';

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

const VIEW_TITLES: Record<string, string> = Object.fromEntries(
  SUPER_ADMIN_MODULES.map((m) => [m.id, m.label]),
);

/** Native expo-router paths — no WebView. */
const NATIVE_MODULE_PATHS: Record<string, string> = Object.fromEntries(
  SUPER_ADMIN_MODULES.map((m) => [m.id, m.route]),
);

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
