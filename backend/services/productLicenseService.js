import mongoose from 'mongoose';

import SchoolProductScope from '../models/SchoolProductScope.js';

import School from '../models/School.js';

import User from '../models/User.js';

import Class from '../models/Class.js';

import { normalizeProductCode } from '../constants/products.js';
import { canonicalProductCode, dedupeAssignmentsByCatalog, matchPlatformProduct, mergeClassLicenses } from '../utils/productCatalogMatch.js';
import {
  sortProductsByCatalogOrder,
  sortRowsByProductCatalogOrder,
} from '../utils/productSort.js';



export function parseClassNumberValue(classNumber) {

  const n = parseInt(String(classNumber ?? '').replace(/\D/g, ''), 10);

  return Number.isFinite(n) ? n : null;

}



export function classNumberInAssignmentRange(classNumber, classesFrom, classesTo) {

  const n = parseClassNumberValue(classNumber);

  const from = parseInt(String(classesFrom), 10);

  const to = parseInt(String(classesTo), 10);

  if (n === null || !Number.isFinite(from) || !Number.isFinite(to)) return false;

  return n >= Math.min(from, to) && n <= Math.max(from, to);

}

export function classLicensedInAssignment(assignment, classNumber) {
  if (!assignment) return false;
  const cn = String(classNumber ?? '').trim();
  if (Array.isArray(assignment.classLicenses) && assignment.classLicenses.length) {
    return assignment.classLicenses.some(
      (l) =>
        String(l.classNumber) === cn ||
        String(l.classNumber).replace(/\D/g, '') === cn.replace(/\D/g, ''),
    );
  }
  return classNumberInAssignmentRange(classNumber, assignment.classesFrom, assignment.classesTo);
}

export function maxStrengthForClassInAssignment(assignment, classNumber) {
  if (!assignment) return 0;
  const cn = String(classNumber ?? '').trim();
  if (Array.isArray(assignment.classLicenses) && assignment.classLicenses.length) {
    const slot = assignment.classLicenses.find(
      (l) =>
        String(l.classNumber) === cn ||
        String(l.classNumber).replace(/\D/g, '') === cn.replace(/\D/g, ''),
    );
    return slot ? Math.max(1, Math.floor(Number(slot.maxStrength) || 0)) : 0;
  }
  return Math.max(1, Math.floor(Number(assignment.maxStrength) || 0));
}

/** Product (book) for a grade from school license rows. */
export function resolveProductCodeForClassNumber(classNumber, assignments = []) {
  const match = assignments.find((a) => classLicensedInAssignment(a, classNumber));
  return match?.productCode ? normalizeProductCode(match.productCode) : '';
}

/** How many grade numbers are in a licensed range (e.g. 6–10 → 5). */

export function countClassSlotsInRange(classesFrom, classesTo) {

  const from = parseInt(String(classesFrom), 10);

  const to = parseInt(String(classesTo), 10);

  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;

  return Math.max(0, Math.max(from, to) - Math.min(from, to) + 1);

}



function mapRawProductAssignmentRow(a) {
  const productCode = normalizeProductCode(a.productCode);
  const classLicenses = Array.isArray(a.classLicenses)
    ? a.classLicenses.map((l) => {
        const subjects = Array.isArray(l.subjects)
          ? l.subjects.map((s) => String(s).trim()).filter(Boolean)
          : [];
        const row = {
          classNumber: String(l.classNumber || '').trim(),
          maxStrength: Math.max(1, Math.floor(Number(l.maxStrength) || 1)),
        };
        if (subjects.length) row.subjects = subjects;
        return row;
      })
    : [];
  return {
    productCode,
    classesFrom: String(a.classesFrom || '').trim(),
    classesTo: String(a.classesTo || '').trim(),
    maxStrength: Math.max(1, Math.floor(Number(a.maxStrength) || 1)),
    classLicenses,
  };
}

function mergeAssignmentRowsByCode(rows) {
  const byCode = new Map();
  for (const row of rows) {
    if (!row?.productCode) continue;
    const existing = byCode.get(row.productCode);
    if (!existing) {
      byCode.set(row.productCode, row);
      continue;
    }
    byCode.set(row.productCode, {
      ...existing,
      classesFrom: existing.classesFrom || row.classesFrom,
      classesTo: existing.classesTo || row.classesTo,
      maxStrength: Math.max(existing.maxStrength || 1, row.maxStrength || 1),
      classLicenses: mergeClassLicenses(existing.classLicenses, row.classLicenses),
    });
  }
  return [...byCode.values()];
}

function aliasCodeFromCatalogAlias(alias) {
  return String(alias || '')
    .toUpperCase()
    .trim()
    .replace(/\+/g, 'PLUS')
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

/** Include alias/canonical codes so RISERS assignments resolve IIT_RISERS product metadata. */
export function expandProductCodesForCatalogLookup(codes = []) {
  const out = new Set();
  for (const raw of codes) {
    const code = normalizeProductCode(raw);
    if (!code) continue;
    out.add(code);
    const catalog = matchPlatformProduct(code);
    if (!catalog) continue;
    if (catalog.canonicalCode) out.add(normalizeProductCode(catalog.canonicalCode));
    for (const alias of catalog.aliases || []) {
      const aliasCode = aliasCodeFromCatalogAlias(alias);
      if (aliasCode) out.add(aliasCode);
    }
  }
  return [...out];
}

function resolveProductMetaForAssignment(productByCode, assignmentCode, catalogProducts = []) {
  const normalized = normalizeProductCode(assignmentCode);
  if (!normalized) return null;
  const direct = productByCode.get(normalized);
  if (direct) return direct;
  const catalog = matchPlatformProduct(normalized);
  if (!catalog) return null;
  const canonical = productByCode.get(normalizeProductCode(catalog.canonicalCode));
  if (canonical) return canonical;
  for (const product of catalogProducts) {
    if (matchPlatformProduct(product.code, product.name)?.key === catalog.key) return product;
  }
  return null;
}



// Short-TTL memo: scope resolution calls this 3-5x per request (teacher content,
// admin loader, product scope, folders). 15s collapses those into one DB read
// while keeping super-admin license edits near-instant.
const ASSIGNMENTS_CACHE_TTL_MS = 15_000;
const assignmentsCache = new Map();

export function invalidateProductAssignmentsCache(adminId) {
  if (adminId) assignmentsCache.delete(String(adminId));
  else assignmentsCache.clear();
}

export async function getProductAssignmentsForAdmin(adminId) {
  const cacheId = String(adminId || '');
  const hit = assignmentsCache.get(cacheId);
  if (hit && Date.now() - hit.at < ASSIGNMENTS_CACHE_TTL_MS) {
    return hit.data;
  }
  const data = await loadProductAssignmentsForAdmin(adminId);
  assignmentsCache.set(cacheId, { at: Date.now(), data });
  return data;
}

/**
 * School/admin productAssignments only — does not inflate with leftover productCodes
 * (which can list every catalog program). Use this for OMR / per-school visibility.
 *
 * When the School document has productAssignments, those win for stream/subjects.
 * Merging admin User.productAssignments used to union leftover MPC tags back in
 * after a school was narrowed to MBIPC-only.
 */
/** School assignment rows win. Admin rows are used only when the school has none. */
export function explicitAssignmentsFromStored(schoolAssignments, adminAssignments) {
  const schoolMapped = dedupeAssignmentsByCatalog(
    (schoolAssignments || []).map(mapRawProductAssignmentRow).filter((a) => a.productCode),
  );
  if (schoolMapped.length) return schoolMapped;
  return dedupeAssignmentsByCatalog(
    (adminAssignments || []).map(mapRawProductAssignmentRow).filter((a) => a.productCode),
  );
}

export async function getExplicitProductAssignmentsForAdmin(adminId) {
  const admin = await User.findById(adminId)
    .select('schoolId productAssignments')
    .lean();
  if (!admin) return [];

  let school = null;
  if (admin.schoolId) {
    school = await School.findById(admin.schoolId).select('productAssignments').lean();
  }
  if (!school?.productAssignments?.length) {
    school = await School.findOne({ adminUserId: adminId }).select('productAssignments').lean();
  }

  return explicitAssignmentsFromStored(school?.productAssignments, admin.productAssignments);
}

async function loadProductAssignmentsForAdmin(adminId) {

  const admin = await User.findById(adminId)

    .select('schoolId productAssignments productCodes')

    .lean();

  if (!admin) return [];



  let school = null;
  if (admin.schoolId) {
    school = await School.findById(admin.schoolId)
      .select('productAssignments productCodes')
      .lean();
  }
  if (!school?.productAssignments?.length) {
    school = await School.findOne({ adminUserId: adminId })
      .select('productAssignments productCodes')
      .lean();
  }

  const schoolAssignments = school?.productAssignments || [];
  const adminAssignments = admin.productAssignments || [];
  const mapped = mergeAssignmentRowsByCode([
    ...schoolAssignments.map(mapRawProductAssignmentRow),
    ...adminAssignments.map(mapRawProductAssignmentRow),
  ]);

  const licensedCodes = [
    ...new Set(
      [
        ...mapped.map((a) => a.productCode),
        ...(admin.productCodes || []).map(normalizeProductCode),
        ...(school?.productCodes || []).map(normalizeProductCode),
      ].filter(Boolean),
    ),
  ];

  const byCode = new Map(mapped.map((row) => [row.productCode, row]));
  for (const code of licensedCodes) {
    if (!byCode.has(code)) {
      byCode.set(code, {
        productCode: code,
        classesFrom: '',
        classesTo: '',
        maxStrength: 1,
        classLicenses: [],
      });
    }
  }

  return dedupeAssignmentsByCatalog(
    [...byCode.values()].filter((a) => a.productCode),
  );

}



/** All licensed product codes for a school admin (school assignments + user fields). */
export async function resolveProductCodesForAdmin(adminId) {
  const admin = await User.findById(adminId)
    .select('productCodes primaryProductCode')
    .lean();
  if (!admin) return [];

  const assignments = await getProductAssignmentsForAdmin(adminId);
  const codes = new Set(
    assignments.map((a) => normalizeProductCode(a.productCode)).filter(Boolean),
  );
  for (const code of admin.productCodes || []) {
    if (code) codes.add(normalizeProductCode(code));
  }
  if (admin.primaryProductCode) {
    codes.add(normalizeProductCode(admin.primaryProductCode));
  }
  return [...codes];
}

export function findAssignmentForClass(assignments, productCode, classNumber) {

  const code = canonicalProductCode(productCode);

  const matches = assignments.filter(
    (a) => a.productCode === code && classLicensedInAssignment(a, classNumber),
  );

  return matches[0] || null;

}



/** Total students enrolled across all classes in an assignment range (for summary only). */

export async function countStudentsForAssignment(adminId, assignment, classDocs = null) {

  const classes =

    classDocs ||

    (await Class.find({ assignedAdmin: adminId, isActive: { $ne: false } })

      .select('classNumber _id')

      .lean());

  const inRange = classes.filter((c) => classLicensedInAssignment(assignment, c.classNumber));

  if (!inRange.length) return 0;



  let total = 0;

  for (const c of inRange) {

    total += await countStudentsInClass(adminId, c._id);

  }

  return total;

}



export async function countStudentsInClass(adminId, classId) {

  if (!mongoose.Types.ObjectId.isValid(classId)) return 0;

  return User.countDocuments({

    assignedAdmin: adminId,

    role: 'student',

    isActive: { $ne: false },

    assignedClass: classId,

  });

}

function classNumbersRequiredByAssignments(assignments) {
  const nums = new Set();
  for (const a of assignments) {
    if (Array.isArray(a.classLicenses) && a.classLicenses.length) {
      a.classLicenses.forEach((l) => {
        const n =
          String(l.classNumber || '').replace(/\D/g, '') || String(l.classNumber || '').trim();
        if (n) nums.add(n);
      });
    } else {
      const from = parseInt(String(a.classesFrom), 10);
      const to = parseInt(String(a.classesTo), 10);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        const lo = Math.min(from, to);
        const hi = Math.max(from, to);
        for (let i = lo; i <= hi; i++) nums.add(String(i));
      }
    }
  }
  return nums;
}

function assignmentsNeedClassProvisioning(assignments, classes) {
  if (!assignments.length) return false;
  const required = classNumbersRequiredByAssignments(assignments);
  if (!required.size) return false;
  const existing = new Set(classes.map((c) => String(c.classNumber)));
  for (const n of required) {
    if (!existing.has(n)) return true;
  }
  return false;
}

async function countStudentsByClassIds(adminId, classIds) {
  const map = new Map();
  if (!classIds.length || !mongoose.Types.ObjectId.isValid(String(adminId))) return map;

  const validIds = classIds.filter((id) => mongoose.Types.ObjectId.isValid(String(id)));
  if (!validIds.length) return map;

  const rows = await User.aggregate([
    {
      $match: {
        assignedAdmin: new mongoose.Types.ObjectId(String(adminId)),
        role: 'student',
        isActive: { $ne: false },
        assignedClass: { $in: validIds.map((id) => new mongoose.Types.ObjectId(String(id))) },
      },
    },
    { $group: { _id: '$assignedClass', count: { $sum: 1 } } },
  ]);

  for (const row of rows) {
    map.set(String(row._id), row.count);
  }
  return map;
}

function countStudentsForAssignmentFromMap(assignment, classDocs, studentCountByClassId) {
  const inRange = classDocs.filter((c) => classLicensedInAssignment(assignment, c.classNumber));
  let total = 0;
  for (const c of inRange) {
    total += studentCountByClassId.get(String(c._id)) || 0;
  }
  return total;
}



/** @deprecated Legacy per-class scope — superseded by school productAssignments */

export async function getLicenseForClass(adminId, productCode, classId) {

  const scope = await SchoolProductScope.findOne({

    adminId,

    productCode: normalizeProductCode(productCode),

  }).lean();

  if (!scope?.classLicenses?.length) return null;

  const cid = String(classId);

  return scope.classLicenses.find((l) => String(l.classId) === cid) || null;

}



export async function getClassCapacityStatus(adminId, classId, productCode) {

  const code = normalizeProductCode(productCode);

  const classDoc = await Class.findById(classId).select('classNumber section').lean();

  if (!classDoc) {

    return {

      licensed: false,

      maxStrength: 0,

      currentCount: 0,

      remaining: 0,

      isFull: true,

    };

  }



  const assignments = await getProductAssignmentsForAdmin(adminId);

  const assignment = findAssignmentForClass(assignments, code, classDoc.classNumber);

  if (!assignment) {

    return {

      licensed: false,

      maxStrength: 0,

      currentCount: 0,

      remaining: 0,

      isFull: true,

    };

  }



  const maxStrengthPerClass = maxStrengthForClassInAssignment(assignment, classDoc.classNumber);

  const currentCount = await countStudentsInClass(adminId, classId);

  const remaining = Math.max(0, maxStrengthPerClass - currentCount);

  const classLabel = classDoc.classNumber

    ? `Class ${classDoc.classNumber}${classDoc.section ? `-${classDoc.section}` : ''}`

    : 'this class';



  return {

    licensed: true,

    maxStrength: maxStrengthPerClass,

    maxStrengthPerClass,

    currentCount,

    remaining,

    isFull: currentCount >= maxStrengthPerClass,

    isLocked: true,

    assignmentLabel: classLabel,

  };

}



/**

 * @throws Error with message suitable for API response

 */

export async function assertCanEnrollStudentInClass(adminId, classId, productCode) {

  const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

  const code = normalizeProductCode(productCode);

  if (!code) {

    throw badRequest('Product is required to enroll a student (book license).');

  }

  if (!classId) {

    throw badRequest('Class is required. Assign the student to a licensed class.');

  }



  const status = await getClassCapacityStatus(adminId, classId, code);

  if (!status.licensed) {

    throw badRequest(

      'This class is outside the licensed range for the selected product. Contact your distributor to update the school sale.',

    );

  }

  if (status.isFull) {

    throw badRequest(

      `Student limit reached for ${status.assignmentLabel || 'this class'} (${status.currentCount}/${status.maxStrength} students). Contact platform admin to increase copies sold.`,

    );

  }

  return status;

}



export async function saveProductClassLicenses(adminId, productCode, classLicenses = []) {

  const code = normalizeProductCode(productCode);

  const cleaned = [];

  const seen = new Set();



  for (const row of classLicenses) {

    const classId = row.classId;

    if (!mongoose.Types.ObjectId.isValid(classId)) continue;

    const key = String(classId);

    if (seen.has(key)) continue;

    seen.add(key);



    const maxStrength = Math.max(1, Math.floor(Number(row.maxStrength) || 0));

    const existing = await SchoolProductScope.findOne({ adminId, productCode: code }).lean();

    const prev = existing?.classLicenses?.find((l) => String(l.classId) === key);

    const currentCount = await countStudentsInClass(adminId, classId);



    if (prev?.isLocked !== false && maxStrength < currentCount) {

      throw new Error(

        `Cannot set book count below current students (${currentCount}) for class ${key}. Remove students first or increase copies sold.`,

      );

    }



    cleaned.push({

      classId,

      maxStrength,

      isLocked: row.isLocked !== false,

    });

  }



  const scope = await SchoolProductScope.findOneAndUpdate(

    { adminId, productCode: code },

    { $set: { classLicenses: cleaned } },

    { upsert: true, new: true },

  ).lean();



  return scope;

}



export async function assignProductsToAdmin(adminId, productCodes = [], primaryProductCode) {

  const codes = [...new Set(productCodes.map(normalizeProductCode).filter(Boolean))];

  const primary = normalizeProductCode(primaryProductCode || codes[0]);

  if (primary && !codes.includes(primary)) codes.unshift(primary);

  await User.findByIdAndUpdate(adminId, {
    $set: {
      productCodes: codes,
      primaryProductCode: primary || codes[0] || '',
    },
  });

  const admin = await User.findById(adminId).select('schoolId').lean();
  let school = null;
  if (admin?.schoolId) {
    school = await School.findById(admin.schoolId);
  }
  if (!school) {
    school = await School.findOne({ adminUserId: adminId });
  }
  if (school) {
    await School.findByIdAndUpdate(school._id, {
      $set: {
        productCodes: codes,
        primaryProductCode: primary || codes[0] || '',
      },
    });
  }

  return codes;

}



export async function buildWorkspaceWithCapacity(adminId) {

  const admin = await User.findById(adminId)

    .select('productCodes primaryProductCode schoolName schoolId productAssignments board')

    .lean();

  if (!admin) return null;



  const assignments = await getProductAssignmentsForAdmin(adminId);

  let school = null;
  if (admin.schoolId) {
    const School = (await import('../models/School.js')).default;
    school = await School.findById(admin.schoolId).lean();
  }

  const assignmentCodes = [...new Set(assignments.map((a) => normalizeProductCode(a.productCode)).filter(Boolean))];
  const schoolCodes = (school?.productCodes || []).map(normalizeProductCode).filter(Boolean);
  const adminCodes = (admin.productCodes || []).map(normalizeProductCode).filter(Boolean);
  const productCodes = [...new Set([...schoolCodes, ...adminCodes, ...assignmentCodes])];
  const lookupCodes = expandProductCodesForCatalogLookup(productCodes);

  const ProductModel = (await import('../models/Product.js')).default;

  let classes = await Class.find({ assignedAdmin: adminId, isActive: { $ne: false } })
    .select('classNumber section name productCode')
    .sort({ classNumber: 1, section: 1 })
    .lean();

  // Never provision classes on workspace GET — license/setup writes own that.
  // Keeps admin home + My Programs fast for already-shipped mobile clients.

  const [activeProducts, studentCountByClassId] = await Promise.all([

    ProductModel

      .find({ code: { $in: lookupCodes.length ? lookupCodes : ['__none__'] }, isActive: true })

      .lean(),

    countStudentsByClassIds(
      adminId,
      classes.map((c) => c._id),
    ),

  ]);

  const activeCodes = new Set(activeProducts.map((p) => normalizeProductCode(p.code)));
  const missingCodes = productCodes.filter((code) => !activeCodes.has(normalizeProductCode(code)));
  let products = activeProducts;
  if (missingCodes.length) {
    const extra = await ProductModel.find({ code: { $in: missingCodes } }).lean();
    products = sortProductsByCatalogOrder([...activeProducts, ...extra]);
  } else {
    products = sortProductsByCatalogOrder(activeProducts);
  }

  const productByCode = new Map(
    products.map((p) => [normalizeProductCode(p.code), p]),
  );



  const assignmentsWithUsage = sortRowsByProductCatalogOrder(
    assignments.map((a) => {
      const hasPerClass = Array.isArray(a.classLicenses) && a.classLicenses.length > 0;
      const maxStrengthPerClass = a.maxStrength;
      const classSlotsInRange = hasPerClass
        ? a.classLicenses.length
        : countClassSlotsInRange(a.classesFrom, a.classesTo);
      const totalMaxStrength = hasPerClass
        ? a.classLicenses.reduce((sum, l) => sum + Math.max(1, Number(l.maxStrength) || 0), 0)
        : maxStrengthPerClass * classSlotsInRange;

      const currentCount = countStudentsForAssignmentFromMap(a, classes, studentCountByClassId);
      const meta = resolveProductMetaForAssignment(productByCode, a.productCode, products);

      return {

        ...a,

        posterUrl: meta?.posterUrl ? String(meta.posterUrl).trim() : '',
        productUpdatedAt: meta?.updatedAt
          ? new Date(meta.updatedAt).toISOString()
          : undefined,

        maxStrengthPerClass,

        classSlotsInRange,

        totalMaxStrength,

        currentCount,

        remaining: Math.max(0, totalMaxStrength - currentCount),

        isFull: classSlotsInRange > 0 && currentCount >= totalMaxStrength,

      };

    }),
    products,
  );



  const { listActiveCatalogProductsBrief } = await import('./productService.js');
  const catalogProducts = await listActiveCatalogProductsBrief();

  return {

    admin: {

      primaryProductCode: admin.primaryProductCode || productCodes[0] || '',

      productCodes,

      productAssignments: assignmentsWithUsage,

    },

    products,

    catalogProducts,

    scopes: [],

    classes: classes.map((c) => ({

      _id: String(c._id),

      classNumber: c.classNumber,

      section: c.section,

      name: c.name,

      productCode: c.productCode || resolveProductCodeForClassNumber(c.classNumber, assignments),

    })),

  };

}

/** Fast workspace for dashboard My Programs — assignments + product posters only. */
export async function buildWorkspaceProgramsSummary(adminId) {
  const admin = await User.findById(adminId)
    .select('productCodes primaryProductCode productAssignments')
    .lean();

  if (!admin) return null;

  const assignments = await getProductAssignmentsForAdmin(adminId);
  const assignmentCodes = [...new Set(assignments.map((a) => normalizeProductCode(a.productCode)).filter(Boolean))];
  const adminCodes = (admin.productCodes || []).map(normalizeProductCode).filter(Boolean);
  const productCodes = [...new Set([...adminCodes, ...assignmentCodes])];
  const lookupCodes = expandProductCodesForCatalogLookup(productCodes);

  const ProductModel = (await import('../models/Product.js')).default;
  const products = lookupCodes.length
    ? sortProductsByCatalogOrder(
        await ProductModel.find({ code: { $in: lookupCodes }, isActive: { $ne: false } }).lean(),
      )
    : [];

  const productByCode = new Map(products.map((p) => [normalizeProductCode(p.code), p]));
  const assignmentsWithMeta = sortRowsByProductCatalogOrder(
    assignments.map((a) => {
    const meta = resolveProductMetaForAssignment(productByCode, a.productCode, products);
    return {
      ...a,
      posterUrl: meta?.posterUrl ? String(meta.posterUrl).trim() : '',
      productUpdatedAt: meta?.updatedAt ? new Date(meta.updatedAt).toISOString() : undefined,
    };
    }),
    products,
  );

  const { listActiveCatalogProductsBrief } = await import('./productService.js');
  const catalogProducts = await listActiveCatalogProductsBrief();

  return {
    admin: {
      primaryProductCode: admin.primaryProductCode || productCodes[0] || '',
      productCodes,
      productAssignments: assignmentsWithMeta,
    },
    products,
    catalogProducts,
    scopes: [],
    classes: [],
  };
}


