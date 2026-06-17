import type { OttOfflineScope, OttOfflineStorageScope } from '@/src/lib/ott-offline';

/** Stable account id from login or /api/auth/me (handles id vs _id and BSON-style objects). */
export function normalizeOttAccountId(
  user?: { id?: unknown; _id?: unknown } | null,
): string {
  for (const key of ['id', '_id'] as const) {
    const raw = user?.[key];
    if (raw == null) continue;
    if (typeof raw === 'object') {
      const oid = (raw as { $oid?: unknown }).$oid;
      if (oid != null) {
        const s = String(oid).trim();
        if (s) return s;
      }
      continue;
    }
    const s = String(raw).trim();
    if (s && s !== '[object Object]') return s;
  }
  return '';
}

/** Per-account offline storage — teachers on the same device do not share downloads. */
export function resolveOttOfflineScope(
  role: OttOfflineScope,
  userId?: string | null,
): OttOfflineStorageScope {
  const id = String(userId || '').trim();
  if (id) return `${role}:${id}` as OttOfflineStorageScope;
  return role;
}
