import type { Router } from 'expo-router';
import { resolveOttMode, type OttAudience, type OttQuotaStatus } from '@/src/lib/ott-api';

export type OttDeepLinkAction = 'auto' | 'download' | 'stream';

export function ottScreenPath(audience: OttAudience): string {
  if (audience === 'admin') return '/admin/ott';
  if (audience === 'teacher') return '/teacher/ott';
  return '/student/ott';
}

/** Open Viswam OTT from learning paths — auto download or stream per school mode. */
export function navigateToOttContent(
  router: Router,
  audience: OttAudience,
  contentId: string,
  action: OttDeepLinkAction = 'auto',
) {
  const id = String(contentId || '').trim();
  if (!id) return;
  router.push({
    pathname: ottScreenPath(audience),
    params: { contentId: id, action },
  } as never);
}

export function parseOttDeepLinkAction(raw?: string): OttDeepLinkAction {
  if (raw === 'download' || raw === 'stream') return raw;
  return 'auto';
}

export function firstRouteParam(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function resolveDeepLinkOttAction(
  action: OttDeepLinkAction,
  quota: OttQuotaStatus | null,
): 'download' | 'stream' | null {
  const mode = resolveOttMode(quota);
  if (action === 'download') {
    return quota?.downloadsEnabled === false ? null : 'download';
  }
  if (action === 'stream') {
    return quota?.streamingEnabled === false ? null : 'stream';
  }
  if (mode === 'download') {
    return quota?.downloadsEnabled === false ? null : 'download';
  }
  if (mode === 'stream') {
    return quota?.streamingEnabled === false ? null : 'stream';
  }
  if (quota?.streamingEnabled !== false) return 'stream';
  if (quota?.downloadsEnabled !== false) return 'download';
  return null;
}
