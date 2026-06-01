import type { AuthUser } from './api';

export function isAbacusUser(user?: AuthUser | null): boolean {
  if (user?.productLine === 'ABACUS') return true;
  if (/@abacus\.com$/i.test(String(user?.email || '').trim())) return true;
  return false;
}

/** Expo-router home for Abacus teacher or student tabs. */
export function abacusHomePath(role?: string): `/abacus/${'teacher' | 'student'}` {
  if (role === 'teacher') return '/abacus/teacher';
  return '/abacus/student';
}
