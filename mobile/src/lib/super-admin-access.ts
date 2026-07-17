import type { AuthUser } from '@/src/lib/api';

const VIEW_TO_MODULE: Record<string, string> = {
  'viswam-ott': 'viswam-ott-studio',
  'viswam-ott-studio': 'viswam-ott-studio',
  'learning-paths': 'subjects-and-content',
  subjects: 'subjects-and-content',
  content: 'subjects-and-content',
  'student-analytics': 'analytics',
  'program-covers': 'products',
};

const ALWAYS_ALLOWED = new Set(['dashboard', 'modules', 'settings', 'account', 'index']);

export function resolveSuperAdminModuleId(viewOrModuleId: string): string {
  return VIEW_TO_MODULE[viewOrModuleId] || viewOrModuleId;
}

function isLegacyUnrestricted(user: AuthUser | null | undefined): boolean {
  if (!user || user.role !== 'super-admin') return false;
  const id = String((user as { id?: string; userId?: string }).id || (user as { userId?: string }).userId || '');
  return id === 'super-admin-001';
}

export function superAdminIsOwner(user: AuthUser | null | undefined): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  return isLegacyUnrestricted(user);
}

/**
 * Fail-closed for team operators: only explicitly granted modules.
 */
export function superAdminCanAccessModule(
  user: AuthUser | null | undefined,
  moduleId: string,
): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (ALWAYS_ALLOWED.has(moduleId)) return true;
  const resolved = resolveSuperAdminModuleId(moduleId);
  if (resolved === 'operators') return superAdminIsOwner(user);
  if (superAdminIsOwner(user)) return true;
  const mods = user.superAdminModules;
  if (!Array.isArray(mods) || !mods.length) return false;
  if (mods.includes(resolved)) return true;
  if (
    (moduleId === 'program-covers' || resolved === 'products') &&
    mods.includes('program-covers')
  ) {
    return true;
  }
  if (resolved === 'viswam-ott-studio' && mods.includes('viswam-ott')) return true;
  if (resolved === 'viswam-ott' && mods.includes('viswam-ott-studio')) return true;
  return false;
}
