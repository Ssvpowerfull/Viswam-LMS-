import { getUser, getUserIdFromAuthToken } from '@/lib/auth-utils';

export type OttOfflineRole = 'student' | 'admin' | 'teacher';

/** Per-account offline folder — teachers on the same PC do not share downloaded videos. */
export function resolveOttOfflineScope(
  role: OttOfflineRole,
  userId?: string | null,
): string {
  const id = String(
    userId || getUserIdFromAuthToken() || getUser()?.id || getUser()?._id || '',
  ).trim();
  if (id) return `${role}:${id}`;
  return role;
}
