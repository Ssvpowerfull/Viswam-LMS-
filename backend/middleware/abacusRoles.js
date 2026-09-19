import { resolvePortalProductsForUserId } from '../services/userProductAccessService.js';

async function ensureAbacusAccess(req) {
  const role = req.user?.role;
  const userId = req.userId || req.user?.userId || req.user?.id;
  if (!userId || !['student', 'teacher'].includes(role)) return false;
  const access = await resolvePortalProductsForUserId(userId, role);
  req.user.availableProducts = { viswam: access.viswam, abacus: access.abacus };
  req.user.productCodes = access.productCodes;
  return access.abacus;
}

export async function requireAbacusTeacher(req, res, next) {
  try {
    if (req.user?.role !== 'teacher') {
      return res.status(403).json({ success: false, message: 'Teacher access required' });
    }
    if (!(await ensureAbacusAccess(req))) {
      return res.status(403).json({ success: false, message: 'Abacus access not enabled for this account' });
    }
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireAbacusStudent(req, res, next) {
  try {
    if (req.user?.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Student access required' });
    }
    if (!(await ensureAbacusAccess(req))) {
      return res.status(403).json({ success: false, message: 'Abacus access not enabled for this account' });
    }
    next();
  } catch (error) {
    next(error);
  }
}

/** LMS teacher or student with Abacus product access (single login). */
export async function requireAbacusPortalUser(req, res, next) {
  try {
    const role = req.user?.role;
    if (!['student', 'teacher'].includes(role)) {
      return res.status(403).json({ success: false, message: 'Abacus student or teacher required' });
    }
    if (!(await ensureAbacusAccess(req))) {
      return res.status(403).json({ success: false, message: 'Abacus access not enabled for this account' });
    }
    next();
  } catch (error) {
    next(error);
  }
}
