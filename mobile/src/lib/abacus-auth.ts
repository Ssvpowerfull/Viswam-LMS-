import type { AuthUser } from './api';
import { isAbacusLogin } from './abacus-api';

export function isAbacusUser(user?: AuthUser | null): boolean {
  if (user?.productLine === 'ABACUS') return true;
  const loginId = String(user?.username || user?.email || '');
  if (isAbacusLogin(loginId)) return true;
  return false;
}

/** Expo-router home for Abacus teacher or student tabs. */
export function abacusHomePath(role?: string): `/abacus/${'teacher' | 'student'}` {
  if (role === 'teacher') return '/abacus/teacher';
  return '/abacus/student';
}
