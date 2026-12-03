import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import AbacusSchool from '../models/AbacusSchool.js';
import AbacusTeacher from '../models/AbacusTeacher.js';
import AbacusStudent from '../models/AbacusStudent.js';
import { abacusLoginLookupFilter } from './abacusUsername.js';
import { normalizeProductCode } from '../constants/products.js';
import { collectSchoolProductCodes } from '../utils/productCatalogMatch.js';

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
    .select('productCodes primaryProductCode productAssignments schoolName schoolCode role isActive')
    .lean();
}

async function applyIndividualAbacusAccess(access, username, adminId, role) {
  if (!access.abacus) return access;
  const login = String(username || '').trim();
  if (!login) return { ...access, abacus: false };
  const school = await AbacusSchool.findOne({ lmsAdminId: adminId, isActive: { $ne: false } }).lean();
  const lookup = abacusLoginLookupFilter(login);
  const Model = role === 'teacher' ? AbacusTeacher : AbacusStudent;
  const hasProfile = school && lookup && await Model.findOne({ schoolId: school._id, isActive: { $ne: false }, ...lookup }).lean();
  return { ...access, abacus: Boolean(hasProfile) };
}

/** OTT is always available for teachers/students; Abacus is an optional add-on per person. */
function ensureLearnerOttAccess(access) {
  return { ...access, viswam: true };
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolveTeacherPortalProducts(teacher) {
  if (!teacher || teacher.isActive === false) return { viswam: true, abacus: false, productCodes: [] };
  const admin = await loadSchoolAdmin(teacher.adminId);
  if (!admin || admin.role !== 'admin' || admin.isActive === false) {
    return { viswam: true, abacus: false, productCodes: [] };
  }
  const access = resolvePortalProductAccess(collectSchoolProductCodes(admin));
  return ensureLearnerOttAccess(
    await applyIndividualAbacusAccess(access, teacher.username || teacher.email, teacher.adminId, 'teacher'),
  );
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolveStudentPortalProducts(student) {
  if (!student || student.isActive === false) return { viswam: true, abacus: false, productCodes: [] };
  const admin = await loadSchoolAdmin(student.assignedAdmin);
  if (!admin || admin.role !== 'admin' || admin.isActive === false) {
    return { viswam: true, abacus: false, productCodes: [] };
  }
  const fromAdmin = resolvePortalProductAccess(collectSchoolProductCodes(admin));
  const licensed = normalizeProductCode(student.licensedProductCode);
  const licensedIsAbacus = licensed === ABACUS_PRODUCT_CODE || /ABACUS/.test(licensed);
  if (licensed && !licensedIsAbacus && !fromAdmin.viswam) {
    return ensureLearnerOttAccess({
      ...fromAdmin,
      viswam: true,
      productCodes: [...fromAdmin.productCodes, licensed],
    });
  }
  return ensureLearnerOttAccess(
    await applyIndividualAbacusAccess(fromAdmin, student.username || student.email, student.assignedAdmin, 'student'),
  );
}

/** @returns {Promise<PortalProductAccess>} */
export async function resolvePortalProductsForUserId(userId, role) {
  // Native Abacus accounts have a different collection/id from LMS accounts.
  const Model = role === 'teacher' ? AbacusTeacher : role === 'student' ? AbacusStudent : null;
  const legacy = Model ? await Model.findById(userId).lean() : null;
  if (legacy) {
    const allowed = await nativeAbacusProfileHasAccess(legacy);
    return { viswam: true, abacus: allowed, productCodes: allowed ? [ABACUS_PRODUCT_CODE] : [] };
  }
  if (role === 'teacher') {
    const teacher = await Teacher.findById(userId).select('adminId isActive username email').lean();
    return resolveTeacherPortalProducts(teacher);
  }
  if (role === 'student') {
    const student = await User.findById(userId)
      .select('assignedAdmin licensedProductCode role isActive username email')
      .lean();
    if (!student || student.role !== 'student') {
      return { viswam: true, abacus: false, productCodes: [] };
    }
    return resolveStudentPortalProducts(student);
  }
  return { viswam: true, abacus: false, productCodes: [] };
}

export async function nativeAbacusProfileHasAccess(profile) {
  if (!profile || profile.isActive === false || !profile.schoolId) return false;
  const school = await AbacusSchool.findById(profile.schoolId).lean();
  if (!school || school.isActive === false) return false;
  // A standalone Abacus school is explicitly provisioned in Abacus management.
  if (!school.lmsAdminId) return true;
  const admin = await loadSchoolAdmin(school.lmsAdminId);
  return Boolean(admin && admin.role === 'admin' && admin.isActive !== false && resolvePortalProductAccess(collectSchoolProductCodes(admin)).abacus);
}

export function attachPortalProductsToUserPayload(userPayload, access) {
  return {
    ...userPayload,
    availableProducts: { viswam: access.viswam, abacus: access.abacus },
    productCodes: access.productCodes,
  };
}
