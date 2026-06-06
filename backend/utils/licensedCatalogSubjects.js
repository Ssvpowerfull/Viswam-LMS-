import mongoose from 'mongoose';
import Subject from '../models/Subject.js';
import Class from '../models/Class.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  classLicensedInAssignment,
  resolveProductCodeForClassNumber,
} from '../services/productLicenseService.js';
import { syncSubjectClassIds } from './subjectClassRelations.js';
import { normalizeClassNumberLabel } from './studentClassContent.js';
import {
  extractPlainSubjectNameForContent,
  subjectGroupKey,
} from './resolveSubjectContentIds.js';

function classNumberVariants(classNumber) {
  const raw = String(classNumber ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  const out = new Set();
  if (raw) out.add(raw);
  if (digits) {
    out.add(digits);
    const n = parseInt(digits, 10);
    if (Number.isFinite(n)) out.add(String(n));
  }
  return [...out].filter(Boolean);
}

/** Subject rows created in Content Studio (product + class). */
export async function findCatalogSubjectIdsForClass(productCode, classNumber) {
  const code = normalizeProductCode(productCode);
  const variants = classNumberVariants(classNumber);
  if (!code || !variants.length) return [];

  const rows = await Subject.find({
    productCode: code,
    isActive: { $ne: false },
    name: { $not: /__deleted__/ },
    $or: variants.map((cn) => ({ classNumber: cn })),
  })
    .select('_id')
    .lean();

  return rows.map((r) => r._id);
}

function normalizeSubjectNameKey(name) {
  return extractPlainSubjectNameForContent(name).toLowerCase().trim();
}

/** Filter catalog subject ids to only those whose plain name is in allowedNames. */
export async function filterCatalogSubjectIdsByNames(subjectIds, allowedNames = []) {
  if (!allowedNames?.length || !subjectIds?.length) return subjectIds || [];
  const allowedKeys = new Set(
    allowedNames.map((n) => subjectGroupKey(String(n || ''))).filter(Boolean),
  );
  if (!allowedKeys.size) return subjectIds;

  const rows = await Subject.find({ _id: { $in: subjectIds } })
    .select('_id name')
    .lean();
  return rows
    .filter((r) => allowedKeys.has(subjectGroupKey(r.name)))
    .map((r) => r._id);
}

export function licensedSubjectsForClass(assignments, productCode, classNumber) {
  const code = normalizeProductCode(productCode);
  const cn = normalizeClassNumberLabel(classNumber);
  if (!code || !cn) return null;
  for (const a of assignments) {
    if (normalizeProductCode(a.productCode) !== code) continue;
    if (!Array.isArray(a.classLicenses)) continue;
    const slot = a.classLicenses.find(
      (l) => normalizeClassNumberLabel(l.classNumber) === cn,
    );
    if (slot?.subjects?.length) {
      return slot.subjects.map((s) => String(s).trim()).filter(Boolean);
    }
  }
  return null;
}

export function isClassLicensedByAssignments(classNumber, assignments = []) {
  if (!assignments?.length) return true;
  const cn = normalizeClassNumberLabel(classNumber);
  if (!cn) return false;
  return assignments.some((a) => classLicensedInAssignment(a, cn));
}

/**
 * Class subject IDs: explicit assignments, classIds links, plus product catalog for licensed grade.
 */
export async function resolveLicensedClassSubjectIds(classDoc, assignments = []) {
  const idStrToOid = new Map();
  const addId = (id) => {
    if (!id) return;
    const oid =
      id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id));
    idStrToOid.set(oid.toString(), oid);
  };

  for (const subj of classDoc?.assignedSubjects || []) {
    addId(subj?._id || subj);
  }

  if (classDoc?._id) {
    const linked = await Subject.find({
      isActive: true,
      name: { $not: /__deleted__/ },
      classIds: classDoc._id,
    })
      .select('_id')
      .lean();
    for (const row of linked) addId(row._id);
  }

  const classNum = normalizeClassNumberLabel(classDoc?.classNumber);
  const productCode =
    normalizeProductCode(classDoc?.productCode) ||
    resolveProductCodeForClassNumber(classNum, assignments);

  if (productCode && classNum) {
    const catalogIds = await findCatalogSubjectIdsForClass(productCode, classNum);
    for (const id of catalogIds) addId(id);
  }

  return Array.from(idStrToOid.values());
}

/**
 * Link Content Studio subjects onto school classes for every licensed grade.
 */
export async function syncLicensedCatalogSubjectsToAdminClasses(adminId, productAssignments = []) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
    return { classesUpdated: 0, subjectsLinked: 0 };
  }

  const assignments = Array.isArray(productAssignments) ? productAssignments : [];
  const classes = await Class.find({
    assignedAdmin: adminId,
    isActive: { $ne: false },
  })
    .select('_id classNumber section productCode assignedSubjects')
    .lean();

  let classesUpdated = 0;
  let subjectsLinked = 0;

  for (const classDoc of classes) {
    const classNum = normalizeClassNumberLabel(classDoc.classNumber);
    if (!classNum) continue;
    if (!isClassLicensedByAssignments(classNum, assignments)) continue;

    const productCode =
      normalizeProductCode(classDoc.productCode) ||
      resolveProductCodeForClassNumber(classNum, assignments);
    if (!productCode) continue;

    let catalogIds = await findCatalogSubjectIdsForClass(productCode, classNum);
    const subjectFilter = licensedSubjectsForClass(assignments, productCode, classNum);
    if (subjectFilter?.length) {
      catalogIds = await filterCatalogSubjectIdsByNames(catalogIds, subjectFilter);
    }
    if (!catalogIds.length) continue;

    const existing = new Set((classDoc.assignedSubjects || []).map((id) => String(id)));
    const toAdd = catalogIds.filter((id) => !existing.has(String(id)));
    if (!toAdd.length) continue;

    const merged = [
      ...(classDoc.assignedSubjects || []),
      ...toAdd.map((id) =>
        id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id)),
      ),
    ];

    await Class.findByIdAndUpdate(classDoc._id, {
      $set: { assignedSubjects: merged, productCode },
    });

    for (const subjectId of toAdd) {
      await syncSubjectClassIds(subjectId, [classDoc._id], adminId);
      subjectsLinked += 1;
    }
    classesUpdated += 1;
  }

  return { classesUpdated, subjectsLinked };
}
