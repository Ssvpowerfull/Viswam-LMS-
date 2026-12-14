import mongoose from 'mongoose';
import Class from '../models/Class.js';
import Subject from '../models/Subject.js';
import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import { normalizeProductCode } from '../constants/products.js';
import { canonicalProductCode, productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import {
  getProductAssignmentsForAdmin,
  classLicensedInAssignment,
  classNumberInAssignmentRange,
} from './productLicenseService.js';
import { licensedSubjectsForClass } from '../utils/licensedCatalogSubjects.js';
import {
  productCodeToLegacyBoard,
  resolvePrimaryProductCode,
} from '../constants/products.js';
import { subjectGroupKey } from '../utils/resolveSubjectContentIds.js';
import { classDisplayName } from '../utils/classDisplayName.js';

function normalizeClassNumber(value) {
  return String(value || '').replace(/\D/g, '') || String(value || '').trim();
}

function normalizeSubjectNames(list) {
  return (Array.isArray(list) ? list : [])
    .map((s) => String(s || '').trim())
    .filter(Boolean);
}

function subjectNameMatches(available, picked) {
  const pickedRaw = String(picked || '').trim();
  const want = subjectGroupKey(pickedRaw);
  const pickedLower = pickedRaw.toLowerCase();
  if (!want && !pickedLower) return false;
  return available.some((a) => {
    const name = String(a || '').trim();
    if (!name) return false;
    const key = subjectGroupKey(name);
    if (want && key === want) return true;
    // License "Maths" vs titles like "Class-6(P):Maths (Chapter-1…)"
    const nameLower = name.toLowerCase();
    if (key && pickedLower.includes(key)) return true;
    if (want && nameLower.includes(want)) return true;
    if (nameLower.length >= 3 && pickedLower.includes(nameLower)) return true;
    return false;
  });
}

/**
 * Normalize teacher product assignment rows from API body.
 */
export function normalizeTeacherProductAssignments(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];

  for (const row of rows) {
    const productCode = normalizeProductCode(row?.productCode);
    if (!productCode) continue;

    const licenses = Array.isArray(row.classLicenses) ? row.classLicenses : [];
    let classLicenses = licenses
      .map((slot) => {
        const classNumber = normalizeClassNumber(slot?.classNumber);
        const subjects = normalizeSubjectNames(slot?.subjects);
        if (!classNumber) return null;
        return { classNumber, subjects };
      })
      .filter(Boolean);

    if (!classLicenses.length) {
      const from = parseInt(String(row?.classesFrom || ''), 10);
      const to = parseInt(String(row?.classesTo || ''), 10);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        for (let n = Math.min(from, to); n <= Math.max(from, to); n += 1) {
          classLicenses.push({ classNumber: String(n), subjects: [] });
        }
      }
    }

    if (!classLicenses.length) continue;
    out.push({ productCode, classLicenses });
  }

  return out;
}

function schoolSlotSubjects(schoolAssignment, classNumber) {
  if (!schoolAssignment) return [];
  const licenses = Array.isArray(schoolAssignment.classLicenses)
    ? schoolAssignment.classLicenses
    : [];
  const slot = licenses.find(
    (l) => normalizeClassNumber(l.classNumber) === normalizeClassNumber(classNumber),
  );
  if (slot?.subjects?.length) return normalizeSubjectNames(slot.subjects);
  if (
    classNumberInAssignmentRange(
      classNumber,
      schoolAssignment.classesFrom,
      schoolAssignment.classesTo,
    )
  ) {
    return licensedSubjectsForClass([schoolAssignment], schoolAssignment.productCode, classNumber) || [];
  }
  return [];
}

function teacherSlotAllowedBySchool(schoolAssignment, classNumber, subjects) {
  if (!schoolAssignment) return false;
  const licenses = Array.isArray(schoolAssignment.classLicenses)
    ? schoolAssignment.classLicenses
    : [];
  const cn = normalizeClassNumber(classNumber);
  const inLicense = licenses.some(
    (l) => normalizeClassNumber(l.classNumber) === cn,
  );
  const inRange =
    !licenses.length &&
    classNumberInAssignmentRange(
      classNumber,
      schoolAssignment.classesFrom,
      schoolAssignment.classesTo,
    );
  if (!inLicense && !inRange) return false;

  const allowed = schoolSlotSubjects(schoolAssignment, classNumber);
  if (!allowed.length) return true;
  return subjects.every((s) => subjectNameMatches(allowed, s));
}

/**
 * Fill empty teacher slot subjects from the school license when possible.
 * Level-based products (e.g. EEL) may have no catalog categories — those slots stay empty (= full level access).
 */
export function enrichTeacherProductAssignmentSubjects(rows, schoolAssignments) {
  const schoolByCode = new Map(
    (schoolAssignments || []).map((a) => [normalizeProductCode(a.productCode), a]),
  );

  for (const row of rows || []) {
    const schoolRow = schoolByCode.get(canonicalProductCode(row.productCode));
    if (!schoolRow) continue;

    for (const slot of row.classLicenses || []) {
      if (normalizeSubjectNames(slot.subjects).length) {
        slot.subjects = normalizeSubjectNames(slot.subjects);
        continue;
      }
      const fromSchool = schoolSlotSubjects(schoolRow, slot.classNumber);
      slot.subjects = fromSchool.length ? [...fromSchool] : [];
    }
  }

  return rows;
}

/**
 * Ensure teacher assignments are a subset of the school's licensed products.
 */
export async function validateTeacherProductAssignments(adminId, rows) {
  const badRequest = (message) => Object.assign(new Error(message), { status: 400 });
  const schoolAssignments = await getProductAssignmentsForAdmin(adminId);
  if (!schoolAssignments.length) {
    throw badRequest(
      'School has no licensed book products. Assign products to the school in School Management first.',
    );
  }

  enrichTeacherProductAssignmentSubjects(rows, schoolAssignments);

  const schoolByCode = new Map(
    schoolAssignments.map((a) => [normalizeProductCode(a.productCode), a]),
  );

  for (const row of rows) {
    const schoolRow = schoolByCode.get(canonicalProductCode(row.productCode));
    if (!schoolRow) {
      throw badRequest(
        `Product ${row.productCode} is not licensed for this school.`,
      );
    }
    for (const slot of row.classLicenses) {
      if (!teacherSlotAllowedBySchool(schoolRow, slot.classNumber, slot.subjects)) {
        throw badRequest(
          `Class/level ${slot.classNumber} or selected subjects are outside the school license for ${row.productCode}.`,
        );
      }
      const schoolSubjects = schoolSlotSubjects(schoolRow, slot.classNumber);
      if (!slot.subjects.length && schoolSubjects.length) {
        throw badRequest(
          `Pick at least one subject or category for ${row.productCode} — class/level ${slot.classNumber}.`,
        );
      }
    }
  }

  return rows;
}

async function findSubjectsForTeacherSlot(adminId, productCode, classNumber, subjectNames) {
  const cn = normalizeClassNumber(classNumber);
  const classDoc = await Class.findOne({
    assignedAdmin: adminId,
    classNumber: cn,
    isActive: { $ne: false },
  })
    .select('_id assignedSubjects')
    .populate('assignedSubjects', '_id name code isActive productCode classNumber')
    .lean();

  const wantKeys = new Set(subjectNames.map((s) => subjectGroupKey(s)).filter(Boolean));
  const found = [];

  const pool = [];
  if (classDoc?.assignedSubjects?.length) {
    pool.push(...classDoc.assignedSubjects);
  }

  const catalogSubjects = await Subject.find({
    adminId,
    isActive: { $ne: false },
    $or: [
      { classNumber: cn },
      { classNumber: String(classNumber) },
      { productCode: normalizeProductCode(productCode) },
    ],
  })
    .select('_id name code classNumber productCode isActive')
    .lean();
  pool.push(...catalogSubjects);

  const seen = new Set();
  for (const subj of pool) {
    if (!subj?._id || subj.isActive === false) continue;
    const name = String(subj.name || subj.code || '').trim();
    if (!name) continue;
    const key = String(subj._id);
    if (seen.has(key)) continue;
    if (wantKeys.size && !wantKeys.has(subjectGroupKey(name))) continue;
    seen.add(key);
    found.push(subj);
  }

  return { classDoc, subjects: found };
}

/**
 * Create class sections for each class/level in a teacher's product assignments.
 */
export async function provisionClassesForTeacherProducts(adminId, productAssignments) {
  if (!adminId || !productAssignments?.length) return { created: 0 };

  const admin = await User.findById(adminId)
    .select('board schoolName primaryProductCode')
    .lean();
  if (!admin) return { created: 0 };

  const validAdminId = new mongoose.Types.ObjectId(String(adminId));
  const legacyBoard =
    admin.board || productCodeToLegacyBoard(resolvePrimaryProductCode(admin));
  const schoolName = admin.schoolName || '';
  const section = 'A';
  let created = 0;

  for (const row of productAssignments) {
    const productCode = normalizeProductCode(row.productCode);
    for (const slot of row.classLicenses || []) {
      const classNum = normalizeClassNumber(slot.classNumber);
      if (!classNum) continue;

      const exists = await Class.findOne({
        assignedAdmin: validAdminId,
        classNumber: classNum,
        section,
      });

      if (exists) {
        if (productCode && exists.productCode !== productCode) {
          exists.productCode = productCode;
          await exists.save();
        } else if (productCode && !exists.productCode) {
          exists.productCode = productCode;
          await exists.save();
        }
        continue;
      }

      await Class.create({
        classNumber: classNum,
        section,
        name: classDisplayName(classNum, section, schoolName),
        description: 'Auto-created from teacher product assignment',
        school: schoolName,
        board: legacyBoard,
        productCode: productCode || '',
        assignedAdmin: validAdminId,
        isActive: true,
        assignedSubjects: [],
      });
      created += 1;
    }
  }

  const schoolAssignments = await getProductAssignmentsForAdmin(adminId);
  const relevantSchool = schoolAssignments.filter((sa) =>
    productAssignments.some(
      (ta) =>
        normalizeProductCode(ta.productCode) === normalizeProductCode(sa.productCode),
    ),
  );
  if (relevantSchool.length) {
    const { syncLicensedCatalogSubjectsToAdminClasses } = await import(
      '../utils/licensedCatalogSubjects.js'
    );
    await syncLicensedCatalogSubjectsToAdminClasses(adminId, relevantSchool);
  }

  return { created };
}

/**
 * Derive legacy teacher fields (classes, subjects, assignments) from product rows.
 */
export async function syncTeacherLegacyFieldsFromProducts(teacher, productAssignments) {
  if (!teacher?.adminId) return teacher;

  const adminId = teacher.adminId;
  const classIdSet = new Set();
  const subjectIdSet = new Set();
  const assignmentRows = [];

  for (const row of productAssignments) {
    const productCode = normalizeProductCode(row.productCode);
    for (const slot of row.classLicenses) {
      const { classDoc, subjects } = await findSubjectsForTeacherSlot(
        adminId,
        productCode,
        slot.classNumber,
        slot.subjects,
      );

      if (classDoc?._id) {
        classIdSet.add(String(classDoc._id));
      } else {
        classIdSet.add(normalizeClassNumber(slot.classNumber));
      }

      for (const subj of subjects) {
        subjectIdSet.add(String(subj._id));
        if (classDoc?._id) {
          assignmentRows.push({
            classId: classDoc._id,
            subjectId: subj._id,
          });
        }
      }
    }
  }

  teacher.productAssignments = productAssignments;
  teacher.assignedClassIds = [...classIdSet];
  teacher.subjects = [...subjectIdSet].map(
    (id) => new mongoose.Types.ObjectId(String(id)),
  );
  teacher.assignments = assignmentRows.map((a) => ({
    classId: a.classId,
    subjectId: a.subjectId,
  }));

  const codes = [
    ...new Set(
      productAssignments
        .map((row) => normalizeProductCode(row.productCode))
        .filter(Boolean),
    ),
  ];
  if (codes.length) {
    const products = await Product.find({ code: { $in: codes } }).select('code name').lean();
    const nameByCode = new Map(products.map((p) => [p.code, p.name]));
    teacher.department = codes.map((c) => nameByCode.get(c) || c).join(' · ');
  }

  teacher.updatedAt = new Date();
  return teacher;
}

function productNamesFromAssignments(productAssignments, nameByCode) {
  const codes = [
    ...new Set(
      normalizeTeacherProductAssignments(productAssignments)
        .map((row) => normalizeProductCode(row.productCode))
        .filter(Boolean),
    ),
  ];
  if (!codes.length) return [];
  return codes.map((c) => nameByCode.get(c) || c);
}

/** Resolve display labels for teacher product rows (batch-friendly). */
export async function enrichTeacherListWithProductLabels(teachers) {
  const rows = Array.isArray(teachers) ? teachers : [];
  const allCodes = [
    ...new Set(
      rows.flatMap((t) =>
        normalizeTeacherProductAssignments(t?.productAssignments)
          .map((a) => normalizeProductCode(a.productCode))
          .filter(Boolean),
      ),
    ),
  ];
  const products = allCodes.length
    ? await Product.find({ code: { $in: allCodes } }).select('code name').lean()
    : [];
  const nameByCode = new Map(products.map((p) => [p.code, p.name]));

  return rows.map((teacher) => {
    const productNames = productNamesFromAssignments(teacher?.productAssignments, nameByCode);
    const productsLabel = productNames.length
      ? productNames.join(' · ')
      : String(teacher?.department || '').trim();
    return {
      ...teacher,
      productNames,
      productsLabel,
      department: productsLabel || teacher?.department || '',
    };
  });
}

function expandAssignmentClassLicenses(assignment) {
  const licenses = Array.isArray(assignment?.classLicenses) ? assignment.classLicenses : [];
  if (licenses.length) {
    return licenses
      .map((l) => ({
        classNumber: normalizeClassNumber(l.classNumber),
        subjects: normalizeSubjectNames(l.subjects),
      }))
      .filter((l) => l.classNumber);
  }
  const from = parseInt(String(assignment?.classesFrom || ''), 10);
  const to = parseInt(String(assignment?.classesTo || ''), 10);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const out = [];
  for (let n = Math.min(from, to); n <= Math.max(from, to); n += 1) {
    out.push({ classNumber: String(n), subjects: [] });
  }
  return out;
}

/** Legacy teachers — scope My Programs to assignedClassIds, not the full school license. */
async function deriveTeacherAssignmentsFromAssignedClasses(teacher) {
  const adminId = teacher?.adminId;
  const classIds = Array.isArray(teacher?.assignedClassIds) ? teacher.assignedClassIds : [];
  if (!adminId || !classIds.length) return [];

  const validObjectIds = classIds.filter((id) => mongoose.Types.ObjectId.isValid(String(id)));
  const classDocs = await Class.find({
    assignedAdmin: adminId,
    isActive: { $ne: false },
    $or: [
      ...(validObjectIds.length ? [{ _id: { $in: validObjectIds } }] : []),
      { classNumber: { $in: classIds.map((id) => String(id)) } },
    ],
  })
    .select('classNumber')
    .lean();

  const classNumbers = [
    ...new Set(
      classDocs
        .map((doc) => normalizeClassNumber(doc.classNumber))
        .filter(Boolean),
    ),
  ];
  if (!classNumbers.length) return [];

  const schoolAssignments = await getProductAssignmentsForAdmin(adminId);
  const out = [];
  for (const assignment of schoolAssignments) {
    const productCode = normalizeProductCode(assignment.productCode);
    if (!productCode) continue;
    const classLicenses = classNumbers
      .filter((cn) => classLicensedInAssignment(assignment, cn))
      .map((classNumber) => ({ classNumber, subjects: [] }));
    if (classLicenses.length) {
      out.push({ productCode, classLicenses });
    }
  }
  return out;
}

/**
 * Teacher's effective product rows.
 * @param {{ strict?: boolean }} options — strict: only explicit teacher assignments (no school-wide fallback)
 */
export async function getTeacherProductAssignments(teacher, options = {}) {
  const { strict = false } = options;
  if (!teacher) return [];
  const explicit = normalizeTeacherProductAssignments(teacher.productAssignments);
  if (explicit.length) return explicit;

  const derived = await deriveTeacherAssignmentsFromAssignedClasses(teacher);
  if (derived.length) return derived;

  if (strict) return [];
  if (teacher.adminId) {
    return (await getProductAssignmentsForAdmin(teacher.adminId))
      .map((a) => ({
        productCode: normalizeProductCode(a.productCode),
        classLicenses: expandAssignmentClassLicenses(a),
      }))
      .filter((r) => r.productCode);
  }
  return [];
}

export function teacherSlotIncludesSubject(slot, subjectName) {
  const names = normalizeSubjectNames(slot?.subjects);
  if (!names.length) return true;
  return subjectNameMatches(names, subjectName);
}

export function isClassLicensedForTeacher(classNumber, productCode, teacherAssignments) {
  const cn = normalizeClassNumber(classNumber);
  const code = normalizeProductCode(productCode);
  for (const row of teacherAssignments) {
    if (code && !productCodesMatchCatalog(code, row.productCode)) continue;
    for (const slot of row.classLicenses || []) {
      if (normalizeClassNumber(slot.classNumber) === cn) return slot;
    }
  }
  return null;
}

export async function formatTeacherProductScopeForApi(teacherId) {
  const teacher = await Teacher.findById(teacherId)
    .select('productAssignments assignedClassIds adminId fullName')
    .lean();
  if (!teacher) return null;

  const rows = await getTeacherProductAssignments(teacher, { strict: true });
  const { dedupeAssignmentsByCatalog } = await import('../utils/productCatalogMatch.js');
  const { expandProductCodesForCatalogLookup } = await import('./productLicenseService.js');
  const dedupedAssignments = dedupeAssignmentsByCatalog(rows);
  const lookupCodes = expandProductCodesForCatalogLookup(
    dedupedAssignments.map((r) => r.productCode),
  );
  const products = lookupCodes.length
    ? await Product.find({
        code: { $in: lookupCodes },
        isActive: { $ne: false },
      })
        .select('code name structureType catalogCategories catalogSubjects posterUrl updatedAt sortOrder')
        .lean()
    : [];

  const productMap = new Map(products.map((p) => [normalizeProductCode(p.code), p]));

  const { sortRowsByProductCatalogOrder } = await import('../utils/productSort.js');
  const { resolveCatalogDisplayName, matchPlatformProduct } = await import('../utils/productCatalogMatch.js');

  const resolveProductForRow = (productCode) => {
    const normalized = normalizeProductCode(productCode);
    const direct = productMap.get(normalized);
    if (direct) return direct;
    const catalog = matchPlatformProduct(normalized);
    if (!catalog) return null;
    const canonical = productMap.get(normalizeProductCode(catalog.canonicalCode));
    if (canonical) return canonical;
    for (const product of products) {
      if (matchPlatformProduct(product.code, product.name)?.key === catalog.key) return product;
    }
    return null;
  };

  const dedupedRows = dedupedAssignments.map((row) => {
    const product = resolveProductForRow(row.productCode);
    const isLevel = product?.structureType === 'level_based';
    return {
      productCode: row.productCode,
      productName: resolveCatalogDisplayName(row.productCode, product?.name || row.productCode),
      structureType: product?.structureType || 'class_based',
      posterUrl: product?.posterUrl || undefined,
      updatedAt: product?.updatedAt
        ? new Date(product.updatedAt).toISOString()
        : undefined,
      sortOrder: Number(product?.sortOrder) || 0,
      slots: (row.classLicenses || []).map((slot) => ({
        classNumber: slot.classNumber,
        label: isLevel ? `Level ${slot.classNumber}` : `Class ${slot.classNumber}`,
        subjects: slot.subjects || [],
        tag: isLevel ? 'categories' : 'subjects',
      })),
    };
  });

  const { listActiveCatalogProductsBrief } = await import('./productService.js');
  const catalogProducts = await listActiveCatalogProductsBrief();

  return {
    teacherId: String(teacherId),
    products: sortRowsByProductCatalogOrder(dedupedRows, products),
    catalogProducts,
  };
}
