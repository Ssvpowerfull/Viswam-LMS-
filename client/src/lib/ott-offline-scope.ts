import { getUser, getUserIdFromAuthToken } from '@/lib/auth-utils';

export type OttOfflineRole = 'student' | 'admin' | 'teacher';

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

/** Per-account offline folder — teachers on the same PC do not share downloaded videos. */
export function resolveOttOfflineScope(
  role: OttOfflineRole,
  userId?: string | null,
): string {
  const id = String(userId || '').trim()
    || normalizeOttAccountId(getUser())
    || getUserIdFromAuthToken()
    || '';
  if (id) return `${role}:${id}`;
  return role;
}
