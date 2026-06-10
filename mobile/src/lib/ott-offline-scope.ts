import type { OttOfflineScope } from '@/src/lib/ott-offline';

/** Per-account offline storage — teachers on the same device do not share downloads. */
export function resolveOttOfflineScope(
  role: OttOfflineScope,
  userId?: string | null,
): string {
  const id = String(userId || '').trim();
  if (id) return `${role}:${id}`;
  return role;
}
