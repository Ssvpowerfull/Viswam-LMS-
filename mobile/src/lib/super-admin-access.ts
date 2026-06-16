import type { AuthUser } from '@/src/lib/api';

export function superAdminCanAccessModule(
  user: AuthUser | null | undefined,
  moduleId: string,
): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (moduleId === 'operators') return superAdminIsOwner(user);
  if (user.isSuperAdminOwner) return true;
  const mods = user.superAdminModules;
  if (!mods || !mods.length) return true;
  return mods.includes(moduleId);
}

export function superAdminIsOwner(user: AuthUser | null | undefined): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  const mods = user.superAdminModules;
  return !mods || !mods.length;
}
