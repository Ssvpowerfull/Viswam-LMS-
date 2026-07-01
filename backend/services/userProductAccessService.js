import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { normalizeProductCode } from '../constants/products.js';

export const ABACUS_PRODUCT_CODE = 'ABACUS';

/** @typedef {{ viswam: boolean; abacus: boolean; productCodes: string[] }} PortalProductAccess */

/**
 * Derive Viswam LMS vs Abacus portal from school product codes (super-admin assignment).
 * - Abacus codes → individual users may get Abacus when they have an Abacus profile
 * - Non-ABACUS products → licensed book content on Viswam
 * - Empty (legacy) → Viswam only
 *
 * Teachers/students always receive OTT (viswam) via ensureLearnerOttAccess — Abacus is additive.
 */
function isAbacusProductCode(code) {
  const normalized = normalizeProductCode(code);
  return normalized === ABACUS_PRODUCT_CODE || /ABACUS/.test(normalized);
}

export function resolvePortalProductAccess(productCodes) {
  const codes = [...new Set((productCodes || []).map(normalizeProductCode).filter(Boolean))];
  if (!codes.length) {
    return { viswam: true, abacus: false, productCodes: codes };
  }
  const hasAbacus = codes.some(isAbacusProductCode);
  const hasViswam = codes.some((c) => !isAbacusProductCode(c));
  return { viswam: hasViswam, abacus: hasAbacus, productCodes: codes };
}

async function loadSchoolAdmin(adminId) {
  if (!adminId) return null;
  return User.findById(adminId)
    .select('productCodes primaryProductCode schoolName schoolCode role isActive')
    .lean();
}

async function applyIndividualAbacusAccess(access, username) {
  if (!access.abacus) return access;
  const login = String(username || '').trim();
  if (!login) return { ...access, abacus: false };
  const { lmsPersonHasActiveAbacusProfile } = await import('./abacusPortalIdentityService.js');
  const hasProfile = await lmsPersonHasActiveAbacusProfile(login);
  return { ...access, abacus: hasProfile };
}

/** OTT is always available for teachers/students; Abacus is an optional add-on per person. */
function ensureLearnerOttAccess(access) {
  return { ...access, viswam: true };
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolveTeacherPortalProducts(teacher) {
  if (!teacher) return { viswam: true, abacus: false, productCodes: [] };
  const admin = await loadSchoolAdmin(teacher.adminId);
  if (!admin || admin.isActive === false) {
    return { viswam: true, abacus: false, productCodes: [] };
  }
  const access = resolvePortalProductAccess(admin.productCodes);
  return ensureLearnerOttAccess(
    await applyIndividualAbacusAccess(access, teacher.username || teacher.email),
  );
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolveStudentPortalProducts(student) {
  if (!student) return { viswam: true, abacus: false, productCodes: [] };
  const admin = await loadSchoolAdmin(student.assignedAdmin);
  const fromAdmin = resolvePortalProductAccess(admin?.productCodes);
  const licensed = normalizeProductCode(student.licensedProductCode);
  const licensedIsAbacus = licensed === ABACUS_PRODUCT_CODE || /ABACUS/.test(licensed);
  if (licensedIsAbacus && !fromAdmin.abacus) {
    const boosted = {
      ...fromAdmin,
      abacus: true,
      productCodes: [...fromAdmin.productCodes, licensed || ABACUS_PRODUCT_CODE],
    };
    return ensureLearnerOttAccess(
      await applyIndividualAbacusAccess(boosted, student.username || student.email),
    );
  }
  if (licensed && !licensedIsAbacus && !fromAdmin.viswam) {
    return ensureLearnerOttAccess({
      ...fromAdmin,
      viswam: true,
      productCodes: [...fromAdmin.productCodes, licensed],
    });
  }
  return ensureLearnerOttAccess(
    await applyIndividualAbacusAccess(fromAdmin, student.username || student.email),
  );
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolvePortalProductsForUserId(userId, role) {
  if (role === 'teacher') {
    const teacher = await Teacher.findById(userId).select('adminId isActive').lean();
    return resolveTeacherPortalProducts(teacher);
  }
  if (role === 'student') {
    const student = await User.findById(userId)
      .select('assignedAdmin licensedProductCode role isActive')
      .lean();
    if (!student || student.role !== 'student') {
      return { viswam: true, abacus: false, productCodes: [] };
    }
    return resolveStudentPortalProducts(student);
  }
  return { viswam: true, abacus: false, productCodes: [] };
}

export function attachPortalProductsToUserPayload(userPayload, access) {
  return {
    ...userPayload,
    availableProducts: { viswam: access.viswam, abacus: access.abacus },
    productCodes: access.productCodes,
  };
}
