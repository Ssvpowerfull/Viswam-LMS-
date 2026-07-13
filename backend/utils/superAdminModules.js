/** Module ids for delegated super-admin access (matches mobile SUPER_ADMIN_MODULES). */
export const SUPER_ADMIN_MODULE_IDS = [
  'dashboard',
  'products',
  'admins',
  'subjects-and-content',
  'ai-content-studio',
  'viswam-ott-studio',
  'viswam-ott-access',
  'periods',
  'exams',
  'calendar',
  'daily-dose',
  'home-banners',
  'analytics',
  'subscriptions',
  'settings',
  'operators',
];

export function normalizeSuperAdminModules(modules) {
  if (!Array.isArray(modules)) return null;
  const allowed = new Set(SUPER_ADMIN_MODULE_IDS);
  const out = [...new Set(modules.map((m) => String(m || '').trim()).filter((m) => allowed.has(m)))];
  return out.length ? out : null;
}

export function superAdminHasModule(user, moduleId) {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  const mods = user.superAdminModules;
  if (!mods || !mods.length) return true;
  return mods.includes(moduleId);
}

export function superAdminHasFullAccess(user) {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  const mods = user.superAdminModules;
  return !mods || !mods.length;
}
