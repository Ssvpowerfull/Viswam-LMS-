/**
 * Super-admin module ACL (web + desktop EXE).
 * Module ids match backend SUPER_ADMIN_MODULE_IDS / mobile SUPER_ADMIN_MODULES.
 */

export type SuperAdminAccessUser = {
  role?: string;
  id?: string;
  userId?: string;
  isSuperAdminOwner?: boolean;
  superAdminModules?: string[] | null;
} | null | undefined;

/** Nav/view ids that map to a different stored module id. */
const VIEW_TO_MODULE: Record<string, string> = {
  'viswam-ott': 'viswam-ott-studio',
  'viswam-ott-studio': 'viswam-ott-studio',
  'learning-paths': 'subjects-and-content',
  subjects: 'subjects-and-content',
  content: 'subjects-and-content',
  'student-analytics': 'analytics',
  courses: 'subjects-and-content',
  'add-admin': 'admins',
};

/** Shell views always available so operators can land and sign out. */
const ALWAYS_ALLOWED_VIEWS = new Set(['dashboard', 'modules', 'settings']);

export function resolveSuperAdminModuleId(viewOrModuleId: string): string {
  return VIEW_TO_MODULE[viewOrModuleId] || viewOrModuleId;
}

/** Legacy env credential JWT (`super-admin-001`) without owner flag. */
export function isLegacyUnrestrictedSuperAdmin(user: SuperAdminAccessUser): boolean {
  if (!user || user.role !== 'super-admin') return false;
  const id = String(user.id || user.userId || '');
  return id === 'super-admin-001';
}

export function superAdminIsOwner(user: SuperAdminAccessUser): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  return isLegacyUnrestrictedSuperAdmin(user);
}

export function superAdminHasFullAccess(user: SuperAdminAccessUser): boolean {
  return superAdminIsOwner(user);
}

/**
 * Fail-closed for delegated operators: only granted modules.
 * Owners (and legacy unrestricted tokens) see everything.
 */
export function superAdminCanAccessModule(
  user: SuperAdminAccessUser,
  moduleOrViewId: string,
): boolean {
  if (!user || user.role !== 'super-admin') return false;
  if (ALWAYS_ALLOWED_VIEWS.has(moduleOrViewId)) return true;
  const moduleId = resolveSuperAdminModuleId(moduleOrViewId);
  if (moduleId === 'operators') return superAdminIsOwner(user);
  if (superAdminIsOwner(user)) return true;
  const mods = user.superAdminModules;
  if (!Array.isArray(mods) || mods.length === 0) return false;
  if (mods.includes(moduleId)) return true;
  // Accept either OTT id if the other was stored
  if (moduleId === 'viswam-ott-studio' && mods.includes('viswam-ott')) return true;
  if (moduleId === 'viswam-ott' && mods.includes('viswam-ott-studio')) return true;
  return false;
}

export function firstAllowedSuperAdminView(
  user: SuperAdminAccessUser,
  candidates: string[],
): string {
  for (const id of candidates) {
    if (superAdminCanAccessModule(user, id)) return id;
  }
  return 'dashboard';
}
