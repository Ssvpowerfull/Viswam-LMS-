/** Module ids for delegated super-admin access (matches mobile SUPER_ADMIN_MODULES). */
export const SUPER_ADMIN_MODULE_IDS = [
  'dashboard',
  'products',
  'admins',
  'subjects-and-content',
  'viswam-ott-studio',
  'viswam-ott-access',
  'periods',
  'exams',
  'omr-assessments',
  'calendar',
  'daily-dose',
  'home-banners',
  'analytics',
  'subscriptions',
  'settings',
  'operators',
];

/** Map API path prefixes / client view ids → stored module id. */
const MODULE_ALIASES = {
  'viswam-ott': 'viswam-ott-studio',
  'viswam-ott-studio': 'viswam-ott-studio',
  'learning-paths': 'subjects-and-content',
  subjects: 'subjects-and-content',
  content: 'subjects-and-content',
  'student-analytics': 'analytics',
  'path-folders': 'subjects-and-content',
  banners: 'home-banners',
  'dashboard-banners': 'home-banners',
  'daily-doses': 'daily-dose',
};

export function resolveSuperAdminModuleId(moduleId) {
  const id = String(moduleId || '').trim();
  return MODULE_ALIASES[id] || id;
}

export function normalizeSuperAdminModules(modules) {
  if (!Array.isArray(modules)) return null;
  const allowed = new Set(SUPER_ADMIN_MODULE_IDS);
  const out = [
    ...new Set(
      modules
        .map((m) => resolveSuperAdminModuleId(m))
        .filter((m) => allowed.has(m)),
    ),
  ];
  return out.length ? out : null;
}

function isLegacyUnrestrictedSuperAdmin(user) {
  if (!user || user.role !== 'super-admin') return false;
  const id = String(user.id || user.userId || '');
  return id === 'super-admin-001';
}

export function superAdminIsOwner(user) {
  if (!user || user.role !== 'super-admin') return false;
  if (user.isSuperAdminOwner) return true;
  return isLegacyUnrestrictedSuperAdmin(user);
}

/**
 * Fail-closed for delegated operators (non-owners with module lists).
 * Owners and legacy env tokens retain full access.
 */
export function superAdminHasModule(user, moduleId) {
  if (!user || user.role !== 'super-admin') return false;
  const resolved = resolveSuperAdminModuleId(moduleId);
  if (resolved === 'operators') return superAdminIsOwner(user);
  if (superAdminIsOwner(user)) return true;
  const mods = user.superAdminModules;
  if (!Array.isArray(mods) || !mods.length) return false;
  if (mods.includes(resolved)) return true;
  if (resolved === 'viswam-ott-studio' && mods.includes('viswam-ott')) return true;
  return false;
}

export function superAdminHasFullAccess(user) {
  return superAdminIsOwner(user);
}

/**
 * Refresh owner/modules from Mongo onto req.user so Usage Report and other
 * tools do not depend on a stale JWT module list.
 */
export async function hydrateSuperAdminAccessFromDb(user) {
  if (!user || user.role !== 'super-admin') return user;
  if (superAdminIsOwner(user)) return user;
  try {
    const User = (await import('../models/User.js')).default;
    const authId = user.userId || user.id;
    let dbUser = null;
    if (authId && String(authId) !== 'super-admin-001') {
      dbUser = await User.findById(authId)
        .select('isSuperAdminOwner superAdminModules username')
        .lean();
    }
    if (!dbUser && user.username) {
      dbUser = await User.findOne({
        username: String(user.username).toLowerCase(),
        role: 'super-admin',
      })
        .select('isSuperAdminOwner superAdminModules username')
        .lean();
    }
    if (dbUser) {
      user.isSuperAdminOwner = !!dbUser.isSuperAdminOwner;
      user.superAdminModules = dbUser.superAdminModules || null;
      if (dbUser.username) user.username = dbUser.username;
    }
  } catch {
    /* keep JWT fields */
  }
  return user;
}

/**
 * Express middleware factory — call after verifyToken + verifySuperAdmin.
 * Use for module-gated route groups.
 */
export function requireSuperAdminModule(...moduleIds) {
  const required = moduleIds.map(resolveSuperAdminModuleId);
  return async (req, res, next) => {
    try {
      const user = req.user;
      if (!user || user.role !== 'super-admin') {
        return res.status(403).json({ success: false, message: 'Access denied. Super admin required.' });
      }
      await hydrateSuperAdminAccessFromDb(user);
      if (superAdminIsOwner(user)) return next();
      const ok = required.some((id) => superAdminHasModule(user, id));
      if (!ok) {
        return res.status(403).json({
          success: false,
          message: 'You do not have access to this super admin tool.',
          code: 'SUPER_ADMIN_MODULE_DENIED',
        });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
