import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;
import { ottShowDownload, ottShowStream, resolveOttMode, type OttAudience, type OttQuotaStatus } from '@/src/lib/ott-api';

export type OttDeepLinkAction = 'auto' | 'open' | 'download' | 'stream';

export function ottScreenPath(audience: OttAudience): string {
  if (audience === 'admin') return '/admin/ott';
  if (audience === 'teacher') return '/teacher/ott';
  return '/student/ott';
}

/** Open OTT focused on one video - auto stream or download based on school mode. */
export function navigateToOttContent(
  router: Router,
  audience: OttAudience,
  contentId: string,
  action: OttDeepLinkAction = 'open',
) {
  const id = String(contentId || '').trim();
  if (!id) return;
  router.push({
    pathname: ottScreenPath(audience),
    params: { contentId: id, action },
  } as never);
}

/** Open OTT browse (full catalog, no deep-link params). */
export function openOttBrowse(router: Router, audience: OttAudience) {
  // navigate (not replace): REPLACE is dropped when targeting a sibling tab
  // from a nested stack (see openPathsBrowse).
  router.navigate(ottScreenPath(audience) as never);
}

/** Open OTT filtered to an assigned product. */
export function navigateToOttProduct(router: Router, audience: OttAudience, productCode: string) {
  const code = String(productCode || '').trim();
  if (!code) return;
  router.push({
    pathname: ottScreenPath(audience),
    params: { productCode: code },
  } as never);
}

export function parseOttDeepLinkAction(raw?: string): OttDeepLinkAction {
  if (raw === 'open' || raw === 'download' || raw === 'stream') return raw;
  return 'auto';
}

export function firstRouteParam(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function resolveDeepLinkOttAction(
  action: OttDeepLinkAction,
  quota: OttQuotaStatus | null,
  quotaReady = true,
): 'download' | 'stream' | null {
  if ((action === 'auto' || action === 'open') && !quotaReady) return null;
  if ((action === 'auto' || action === 'open') && !quota) return null;

  const mode = resolveOttMode(quota);
  if (action === 'download') {
    return ottShowDownload(quota) ? 'download' : null;
  }
  if (action === 'stream') {
    return ottShowStream(quota) ? 'stream' : null;
  }
  if (mode === 'download') {
    return ottShowDownload(quota) ? 'download' : null;
  }
  if (mode === 'stream') {
    return ottShowStream(quota) ? 'stream' : null;
  }
  if (ottShowStream(quota)) return 'stream';
  if (ottShowDownload(quota)) return 'download';
  return null;
}
