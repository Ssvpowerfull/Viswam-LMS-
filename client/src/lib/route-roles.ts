/**
 * HUI-012: which verified role may open a staff route. Pure (no imports) so node:test can run it.
 * The role must come from a fresh /api/auth/me response, never from localStorage.
 */

const STAFF_ROUTE_ROLES: ReadonlyArray<readonly [prefix: string, role: string]> = [
  ['/super-admin', 'super-admin'],
  ['/admin', 'admin'],
  ['/teacher', 'teacher'],
];

export function requiredRoleForPath(path: string): string | null {
  for (const [prefix, role] of STAFF_ROUTE_ROLES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return role;
  }
  return null;
}

export function homePathForRole(role: string | undefined): string {
  if (role === 'super-admin') return '/super-admin/dashboard';
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'teacher') return '/teacher/dashboard';
  return '/dashboard';
}

export type RouteAccess = { kind: 'allow' } | { kind: 'redirect'; to: string };

/** `user` is the verified /me user, or null when there is no valid session. */
export function decideRouteAccess(path: string, user: { role?: string } | null): RouteAccess {
  const required = requiredRoleForPath(path);
  if (!required) return { kind: 'allow' };
  if (!user) return { kind: 'redirect', to: '/' };
  if (user.role === required) return { kind: 'allow' };
  return { kind: 'redirect', to: homePathForRole(user.role) };
}
