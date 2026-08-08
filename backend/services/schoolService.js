import mongoose from 'mongoose';
import School from '../models/School.js';
import User from '../models/User.js';
import { isStoredCurriculumBoard } from '../constants/boards.js';
import { normalizeProductCode, resolvePrimaryProductCode } from '../constants/products.js';

/** Keep only digits, max 10 (Indian mobile). Empty string if none. */
/** Normalize school code: uppercase, spaces → underscores, strip invalid chars. */
export function normalizeSchoolCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '');
}

export function isValidSchoolCode(code) {
  const c = normalizeSchoolCode(code);
  return c.length >= 2 && c.length <= 32 && /^[A-Z][A-Z0-9_-]*$/.test(c);
}

export async function assertSchoolCodeAvailable(schoolCode, excludeSchoolId = null) {
  const code = normalizeSchoolCode(schoolCode);
  if (!isValidSchoolCode(code)) {
    throw new Error('School code is required (2–32 characters: letters, numbers, underscores)');
  }
  const q = { schoolCode: code };
  if (excludeSchoolId && mongoose.Types.ObjectId.isValid(String(excludeSchoolId))) {
    q._id = { $ne: new mongoose.Types.ObjectId(String(excludeSchoolId)) };
  }
  const existing = await School.findOne(q).select('_id name adminUserId').lean();
  if (existing) {
    let adminValid = false;
    if (existing.adminUserId) {
      adminValid = Boolean(
        await User.exists({ _id: existing.adminUserId, role: 'admin', isActive: { $ne: false } }),
      );
    }
    if (!adminValid) {
      await School.deleteOne({ _id: existing._id });
      return code;
    }
    throw new Error(`School code "${code}" is already used by ${existing.name || 'another school'}`);
  }
  return code;
}

/** Remove partial school-create rows left by failed API calls (not shown in school list). */
export async function cleanupStaleSchoolCreateArtifacts({ schoolCode, username } = {}) {
  const code = normalizeSchoolCode(schoolCode);
  const login = String(username || '')
    .trim()
    .toLowerCase();

  if (code) {
    const orphans = await School.find({ schoolCode: code }).select('_id adminUserId').lean();
    for (const row of orphans) {
      if (!row.adminUserId) {
        await School.deleteOne({ _id: row._id });
        continue;
      }
      const adminOk = await User.exists({
        _id: row.adminUserId,
        role: 'admin',
        isActive: { $ne: false },
      });
      if (!adminOk) {
        await School.deleteOne({ _id: row._id });
      }
    }
  }

  if (login) {
    const adminUser = await User.findOne({ username: login, role: 'admin' }).select('_id').lean();
    if (adminUser?._id) {
      const linked = await School.findOne({ adminUserId: adminUser._id }).select('_id').lean();
      if (!linked) {
        await User.deleteOne({ _id: adminUser._id });
      }
    }
  }
}

export function normalizePhoneTenDigits(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(0, 10);
  return digits;
}

export function isValidOptionalPhoneTenDigits(raw) {
  const digits = normalizePhoneTenDigits(raw);
  return digits.length === 0 || digits.length === 10;
}

export const normalizeSchoolDetails = (raw, fallbackState) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stateVal =
    (typeof src.state === 'string' && src.state.trim()) ||
    (typeof fallbackState === 'string' && fallbackState.trim()) ||
    '';
  return {
    doorNo: String(src.doorNo || '').trim(),
    street: String(src.street || '').trim(),
    area: String(src.area || '').trim(),
    city: String(src.city || '').trim(),
    district: String(src.district || '').trim(),
    state: stateVal,
    medium: String(src.medium || '').trim(),
    classesFrom: String(src.classesFrom || '').trim(),
    classesTo: String(src.classesTo || '').trim(),
    totalStrength: String(src.totalStrength || '').trim(),
    schoolType: String(src.schoolType || '').trim(),
    photos: Array.isArray(src.photos) ? src.photos.map((p) => String(p).trim()).filter(Boolean) : [],
  };
};

function classNumbersFromRange(classesFrom, classesTo) {
  const from = parseInt(String(classesFrom), 10);
  const to = parseInt(String(classesTo), 10);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const nums = [];
  for (let i = lo; i <= hi; i++) nums.push(String(i));
  return nums;
}

function normalizeOneProductAssignment(row) {
  const productCode = normalizeProductCode(row.productCode);
  if (!productCode) return null;

  const rawLicenses = Array.isArray(row.classLicenses) ? row.classLicenses : [];
  const classLicenses = rawLicenses
    .map((l) => {
      const subjects = Array.isArray(l.subjects)
        ? l.subjects.map((s) => String(s).trim()).filter(Boolean)
        : [];
      const row = {
        classNumber: String(l.classNumber ?? '').replace(/\D/g, '') || String(l.classNumber ?? '').trim(),
        maxStrength: Math.max(1, Math.floor(Number(l.maxStrength) || 0)),
      };
      if (subjects.length) row.subjects = subjects;
      return row;
    })
    .filter((l) => l.classNumber && l.maxStrength > 0);

  if (classLicenses.length) {
    const nums = classLicenses.map((l) => parseInt(l.classNumber, 10)).filter((n) => Number.isFinite(n));
    const classesFrom = nums.length ? String(Math.min(...nums)) : '';
    const classesTo = nums.length ? String(Math.max(...nums)) : '';
    return {
      productCode,
      classesFrom,
      classesTo,
      maxStrength: classLicenses[0].maxStrength,
      classLicenses,
    };
  }

  const classesFrom = String(row.classesFrom ?? '').trim();
  const classesTo = String(row.classesTo ?? '').trim();
  const maxStrength = Math.max(1, Math.floor(Number(row.maxStrength) || 0));
  if (!classesFrom || !classesTo || maxStrength <= 0) return null;

  return {
    productCode,
    classesFrom,
    classesTo,
    maxStrength,
    classLicenses: classNumbersFromRange(classesFrom, classesTo).map((classNumber) => ({
      classNumber,
      maxStrength,
    })),
  };
}

export function normalizeProductAssignments(body) {
  const raw = body?.productAssignments;
  const schoolDetails = body?.schoolDetails || {};
  const legacyCodes = (Array.isArray(body?.productCodes) ? body.productCodes : [])
    .map(normalizeProductCode)
    .filter(Boolean);

  if (Array.isArray(raw) && raw.length > 0) {
    const rows = raw
      .map((row) => normalizeOneProductAssignment(row))
      .filter((row) => row && row.productCode);
    if (rows.length) return rows;
  }

  if (legacyCodes.length) {
    return legacyCodes.map((code) => ({
      productCode: code,
      classesFrom: String(schoolDetails.classesFrom ?? '').trim() || '1',
      classesTo: String(schoolDetails.classesTo ?? '').trim() || '12',
      maxStrength: Math.max(
        1,
        Math.floor(Number(schoolDetails.totalStrength) || 30),
      ),
    }));
  }

  const single = normalizeProductCode(
    body?.primaryProductCode || body?.primaryProduct || body?.board,
  );
  if (single) {
    return [
      {
        productCode: single,
        classesFrom: String(schoolDetails.classesFrom ?? '').trim() || '1',
        classesTo: String(schoolDetails.classesTo ?? '').trim() || '12',
        maxStrength: Math.max(
          1,
          Math.floor(Number(schoolDetails.totalStrength) || 30),
        ),
      },
    ];
  }

  return [];
}

function existingSchoolPlain(existingSchool) {
  if (!existingSchool) return null;
  return typeof existingSchool.toObject === 'function'
    ? existingSchool.toObject()
    : existingSchool;
}

function existingProductAssignments(existing) {
  if (!existing) return [];
  return (existing.productAssignments || [])
    .map((row) => normalizeOneProductAssignment(row))
    .filter(Boolean);
}

/** Build school document fields from create/update request body */
export function buildSchoolFieldsFromBody(body, { existingSchool = null } = {}) {
  const existing = existingSchoolPlain(existingSchool);
  const {
    schoolName,
    schoolCode: rawSchoolCode,
    schoolLogo,
    contactPerson,
    phone,
    secondaryContactPerson,
    secondaryContactPhone,
    place,
    pin,
    state,
    schoolDetails: rawSchoolDetails,
    board,
    primaryProduct,
    primaryProductCode: rawPrimary,
    productCodes: rawCodes,
    isAsliPrepExclusive: rawExclusive,
  } = body || {};

  // Only the structured list fields (productAssignments / productCodes) count as
  // "caller wants to replace the whole product list" — board/primaryProductCode
  // alone are legacy convenience fields that many smaller edit forms (contact
  // info, active toggle, etc.) include incidentally without re-sending the
  // school's full product list. Treating those as a full-replacement signal
  // silently dropped previously-licensed products (Abacus included) whenever
  // such a form saved — see the ARCHITECTURE NOTE where this is consumed in
  // superAdminController.js's updateAdmin.
  const explicitProducts =
    body?.productAssignments !== undefined || body?.productCodes !== undefined;

  let productAssignments = explicitProducts
    ? normalizeProductAssignments(body)
    : existingProductAssignments(existing);
  if (!productAssignments.length && !explicitProducts) {
    productAssignments = normalizeProductAssignments(body);
  }

  let codes = [...new Set(productAssignments.map((a) => a.productCode).filter(Boolean))];
  if (!codes.length && Array.isArray(existing?.productCodes) && existing.productCodes.length) {
    codes = existing.productCodes.map(normalizeProductCode).filter(Boolean);
  }
  if (!codes.length && Array.isArray(rawCodes) && rawCodes.length) {
    codes = rawCodes.map(normalizeProductCode).filter(Boolean);
  }

  const primary =
    (rawPrimary !== undefined ? normalizeProductCode(rawPrimary) : '') ||
    (primaryProduct !== undefined ? normalizeProductCode(primaryProduct) : '') ||
    existing?.primaryProductCode ||
    productAssignments[0]?.productCode ||
    codes[0] ||
    normalizeProductCode(board || existing?.board || 'MATH_WORKBOOK_G6');
  if (primary && !codes.includes(primary)) codes.unshift(primary);

  const exclusive =
    rawExclusive === undefined || rawExclusive === null
      ? existing?.isAsliPrepExclusive ??
        (primary === 'VISWAM_PREP' || primary === 'ABACUS')
      : Boolean(rawExclusive);
  const finalBoard =
    primary === 'VISWAM_PREP'
      ? 'ASLI_EXCLUSIVE_SCHOOLS'
      : primary === 'VISWAM_SCHOOL'
        ? 'CBSE'
        : primary || existing?.board || 'CBSE';

  const existingSd =
    existing?.schoolDetails && typeof existing.schoolDetails === 'object'
      ? existing.schoolDetails
      : {};
  const mergedSchoolDetailsInput = {
    ...existingSd,
    ...(rawSchoolDetails && typeof rawSchoolDetails === 'object' ? rawSchoolDetails : {}),
    ...(body?.city !== undefined ? { city: body.city } : {}),
    ...(body?.district !== undefined ? { district: body.district } : {}),
  };
  const stateForDetails =
    state !== undefined ? state : body?.state !== undefined ? body.state : existingSd.state;
  const schoolDetails = normalizeSchoolDetails(mergedSchoolDetailsInput, stateForDetails);
  const placeLine =
    (place !== undefined ? String(place || '').trim() : '') ||
    existing?.place ||
    [schoolDetails.city, schoolDetails.district, schoolDetails.state].filter(Boolean).join(', ');

  const schoolCode =
    rawSchoolCode !== undefined
      ? normalizeSchoolCode(rawSchoolCode)
      : existing?.schoolCode
        ? normalizeSchoolCode(existing.schoolCode)
        : '';

  return {
    name:
      schoolName !== undefined
        ? String(schoolName || '').trim()
        : String(existing?.name || '').trim(),
    schoolCode: schoolCode || undefined,
    schoolLogo:
      schoolLogo !== undefined ? String(schoolLogo || '').trim() : String(existing?.schoolLogo || '').trim(),
    contactPerson:
      contactPerson !== undefined
        ? String(contactPerson || '').trim()
        : String(existing?.contactPerson || '').trim(),
    phone:
      phone !== undefined ? normalizePhoneTenDigits(phone) : normalizePhoneTenDigits(existing?.phone),
    secondaryContactPerson:
      secondaryContactPerson !== undefined
        ? String(secondaryContactPerson || '').trim()
        : String(existing?.secondaryContactPerson || '').trim(),
    secondaryContactPhone:
      secondaryContactPhone !== undefined
        ? normalizePhoneTenDigits(secondaryContactPhone)
        : normalizePhoneTenDigits(existing?.secondaryContactPhone),
    place: placeLine,
    pin: pin !== undefined ? String(pin || '').trim() : String(existing?.pin || '').trim(),
    schoolDetails,
    board: finalBoard,
    curriculumBoard: exclusive ? undefined : existing?.curriculumBoard || 'CBSE',
    primaryProductCode: primary,
    productCodes: codes,
    productAssignments,
    isAsliPrepExclusive: exclusive,
  };
}

/** Copy school profile onto admin user for legacy code paths */
export function applySchoolToAdminUser(admin, school) {
  if (!admin || !school) return;
  admin.schoolId = school._id;
  admin.schoolName = school.name;
  admin.schoolCode = school.schoolCode || '';
  admin.schoolLogo = school.schoolLogo;
  admin.contactPerson = school.contactPerson;
  admin.phone = school.phone;
  admin.secondaryContactPerson = school.secondaryContactPerson;
  admin.secondaryContactPhone = school.secondaryContactPhone;
  admin.place = school.place;
  admin.pin = school.pin;
  admin.schoolDetails = school.schoolDetails;
  admin.board = school.board;
  admin.curriculumBoard = school.curriculumBoard;
  admin.isAsliPrepExclusive = school.isAsliPrepExclusive;
  admin.primaryProductCode =
    school.primaryProductCode || resolvePrimaryProductCode(school);
  admin.productCodes = school.productCodes?.length
    ? school.productCodes.map(normalizeProductCode)
    : admin.primaryProductCode
      ? [admin.primaryProductCode]
      : [];
  admin.productAssignments = Array.isArray(school.productAssignments)
    ? school.productAssignments.map((a) => normalizeOneProductAssignment(a)).filter(Boolean)
    : [];
}

/** API shape for School Management UI (id = admin login id for backward compatibility) */
export function formatSchoolListItem(school, admin, stats = {}) {
  const sd = school?.schoolDetails || {};
  const adminUserId = admin?._id || school?.adminUserId;
  return {
    id: (adminUserId || school?._id)?.toString(),
    adminUserId: adminUserId?.toString() || '',
    schoolId: school?._id?.toString(),
    name: admin?.fullName || school?.contactPerson || '',
    username: admin?.username || '',
    email: admin?.email || '',
    board: school?.board,
    primaryProductCode: school?.primaryProductCode || resolvePrimaryProductCode(school),
    productCodes: school?.productCodes || [],
    productAssignments: school?.productAssignments || admin?.productAssignments || [],
    schoolName: school?.name,
    schoolCode: school?.schoolCode || '',
    schoolLogo: school?.schoolLogo,
    contactPerson: school?.contactPerson,
    phone: school?.phone,
    secondaryContactPerson: school?.secondaryContactPerson,
    secondaryContactPhone: school?.secondaryContactPhone,
    place: school?.place,
    pin: school?.pin,
    state: sd.state || school?.place || '',
    schoolDetails: sd,
    permissions: admin?.permissions || [],
    curriculumBoard:
      school?.curriculumBoard ||
      (isStoredCurriculumBoard(school?.board) ? String(school.board).toUpperCase().trim() : 'CBSE'),
    isVishwamEduExclusive:
      school?.isAsliPrepExclusive === true ||
      school?.isVishwamEduExclusive === true ||
      school?.board === 'ASLI_EXCLUSIVE_SCHOOLS' ||
      school?.board === 'VISHWAM_EDU',
    status: (admin?.isActive !== false && school?.isActive !== false) ? 'Active' : 'Inactive',
    joinDate: school?.createdAt || admin?.createdAt,
    createdBySuperAdminUsername: school?.createdBySuperAdminUsername || '',
    stats: {
      students: stats.students ?? 0,
      teachers: stats.teachers ?? 0,
      videos: stats.videos ?? 0,
      assessments: stats.assessments ?? 0,
      exams: stats.exams ?? 0,
      totalExamsTaken: stats.totalExamsTaken ?? 0,
      averageScore: stats.averageScore ?? 0,
      averageAccuracy: stats.averageAccuracy ?? 0,
    },
    analytics: stats.analytics,
  };
}

export async function findSchoolByAdminId(adminId) {
  if (!adminId) return null;
  return School.findOne({ adminUserId: adminId }).lean();
}

export async function deleteSchoolById(schoolId) {
  if (!schoolId) return null;
  return School.findByIdAndDelete(schoolId);
}

/**
 * Resolve school + admin login from route param (admin user id or schools collection id).
 */
export async function resolveSchoolAndAdminByParamId(paramId) {
  const id = String(paramId || '').trim();
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return { admin: null, school: null };
  }

  let admin = await User.findById(id);
  if (admin?.role === 'admin') {
    const school = admin.schoolId
      ? await School.findById(admin.schoolId)
      : await School.findOne({ adminUserId: admin._id });
    return { admin, school };
  }

  let school = await School.findById(id);
  if (!school) {
    school = await School.findOne({ adminUserId: id });
  }

  if (!school) {
    return { admin: null, school: null };
  }

  if (school.adminUserId) {
    admin = await User.findById(school.adminUserId);
    if (admin?.role !== 'admin') {
      admin = null;
    }
  }

  return { admin, school };
}
