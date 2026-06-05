import School from '../models/School.js';
import User from '../models/User.js';
import {
  legacyBoardToProductCode,
  normalizeProductCode,
  resolvePrimaryProductCode,
} from '../constants/products.js';
import { applySchoolToAdminUser, findSchoolByAdminId } from './schoolService.js';

export const NO_SCHOOL_PRODUCTS_MESSAGE =
  'School has no book products assigned. Ask Super Admin to open School Management, edit this school, and add book products (e.g. VISWAM School, IIT Winners), then try again.';

function hasExplicitProductLicense(entity) {
  if (!entity) return false;
  if (
    Array.isArray(entity.productAssignments) &&
    entity.productAssignments.some((row) => normalizeProductCode(row?.productCode))
  ) {
    return true;
  }
  if (Array.isArray(entity.productCodes) && entity.productCodes.length > 0) return true;
  if (entity.primaryProductCode && String(entity.primaryProductCode).trim()) return true;
  return false;
}

async function loadSchoolForAdmin(admin) {
  if (!admin?._id) return null;
  const select =
    'primaryProductCode productCodes productAssignments board name schoolCode schoolLogo contactPerson phone adminUserId';

  if (admin.schoolId) {
    const byId = await School.findById(admin.schoolId).select(select).lean();
    if (byId) return byId;
  }

  return findSchoolByAdminId(admin._id);
}

/**
 * Resolve licensed product code for a school admin (student/class creation).
 * Syncs stale admin records from School when the school has products but admin does not.
 */
export async function resolveAdminLicensedProductCode(admin, rawProductCode) {
  if (!admin) return null;

  if (rawProductCode) {
    const fromBody = normalizeProductCode(rawProductCode);
    if (fromBody) return fromBody;
  }

  if (hasExplicitProductLicense(admin)) {
    return resolvePrimaryProductCode(admin);
  }

  const school = await loadSchoolForAdmin(admin);

  if (school && hasExplicitProductLicense(school)) {
    try {
      const adminDoc = await User.findById(admin._id);
      if (adminDoc) {
        applySchoolToAdminUser(adminDoc, school);
        await adminDoc.save();
      }
    } catch (err) {
      console.warn('resolveAdminLicensedProductCode: admin sync failed:', err?.message);
    }
    return resolvePrimaryProductCode(school);
  }

  const board = admin.board || school?.board || 'ASLI_EXCLUSIVE_SCHOOLS';
  const legacy = legacyBoardToProductCode(board);
  return legacy || null;
}
