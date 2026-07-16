import mongoose from 'mongoose';
import Teacher from '../models/Teacher.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  getProductAssignmentsForAdmin,
  resolveProductCodeForClassNumber,
} from '../services/productLicenseService.js';
import {
  getTeacherProductAssignments,
  isClassLicensedForTeacher,
  teacherSlotIncludesSubject,
} from '../services/teacherProductScope.js';
import {
  isClassLicensedByAssignments,
  resolveLicensedClassSubjectIds,
  syncLicensedCatalogSubjectsToAdminClasses,
  filterCatalogSubjectIdsByNames,
  findCatalogSubjectIdsForClass,
} from './licensedCatalogSubjects.js';
import {
  normalizeClassNumberLabel,
  classLabelFromContent,
} from './studentClassContent.js';
import { filterToActiveCatalogSubjectIds } from './activeCatalog.js';
import {
  extractPlainSubjectNameForContent,
  subjectGroupKey,
} from './resolveSubjectContentIds.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';

function productCodeMatchesRow(productCode, row) {
  if (!productCode) return true;
  const code = normalizeProductCode(productCode);
  if (!code) return true;
  const rowCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  if (!rowCode) return true;
  const rowName =
    typeof row.subject === 'object' ? row.subject?.name || row.subject?.code : '';
  return productCodesMatchCatalog(code, rowCode, rowName);
}

function subjectNameFromRow(row) {
  const subj = row?.subject;
  if (!subj) return '';
  if (typeof subj === 'object') {
    return extractPlainSubjectNameForContent(String(subj.name || subj.code || ''));
  }
  return '';
}

function isPathFolderRow(row) {
  const id = row?.pathTopicFolderId;
  return id != null && String(id).trim() !== '';
}

/** Path-folder videos are product-scoped — any licensed class on that product is enough. */
function firstTeacherSlotForProduct(productCode, teacherAssignments) {
  const code = normalizeProductCode(productCode);
  for (const assignment of teacherAssignments) {
    if (code && !productCodesMatchCatalog(code, assignment.productCode)) continue;
    for (const slot of assignment.classLicenses || []) {
      const classNumber = normalizeClassNumberLabel(slot.classNumber);
      if (!classNumber) continue;
      return {
        slot,
        productCode: normalizeProductCode(assignment.productCode),
        classNumber,
      };
    }
  }
  return null;
}

function teacherCanAccessPathFolderRow(row, teacherAssignments) {
  const rowProductCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  if (rowProductCode) {
    return Boolean(firstTeacherSlotForProduct(rowProductCode, teacherAssignments));
  }
  return teacherAssignments.some(
    (assignment) => Boolean(firstTeacherSlotForProduct(assignment.productCode, teacherAssignments)),
  );
}

export function contentFileUrl(row) {
  const direct = String(row?.fileUrl || '').trim();
  if (direct) return direct;
  const urls = row?.fileUrls;
  if (Array.isArray(urls)) {
    for (const entry of urls) {
      const u = String(entry || '').trim();
      if (u) return u;
    }
  }
  return '';
}

function teacherSlotIncludesSubjectName(slot, subjectName) {
  const names = (slot?.subjects || [])
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (!names.length) return true;
  const want = subjectGroupKey(subjectName);
  if (!want) return false;
  return names.some((n) => subjectGroupKey(n) === want);
}

async function buildTeacherContentContexts(adminId, teacherAssignments, schoolAssignments, subjectIdFilter) {
  const Class = (await import('../models/Class.js')).default;

  const loadAdminClasses = () =>
    Class.find({
      assignedAdmin: adminId,
      isActive: { $ne: false },
    })
      .select('_id classNumber assignedSubjects productCode')
      .populate('assignedSubjects', '_id name code isActive productCode classNumber')
      .lean();

  let adminClasses = await loadAdminClasses();

  if (!adminClasses.length && teacherAssignments.length) {
    const { provisionClassesForTeacherProducts } = await import(
      '../services/teacherProductScope.js'
    );
    await provisionClassesForTeacherProducts(adminId, teacherAssignments);
    adminClasses = await loadAdminClasses();
  }

  const buildFromClasses = async (classes) => {
    const contexts = [];
    const seenKeys = new Set();

    const buildOneContext = async (classDoc, classNum, productCode, teacherSlot) => {
      const code = normalizeProductCode(productCode) || '';

      let librarySubjectIds = await resolveLicensedClassSubjectIds(
        classDoc,
        schoolAssignments.length ? schoolAssignments : teacherAssignments,
      );
      librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

      const slotSubjects = (teacherSlot?.subjects || [])
        .map((s) => String(s).trim())
        .filter(Boolean);
      if (slotSubjects.length) {
        librarySubjectIds = await filterCatalogSubjectIdsByNames(librarySubjectIds, slotSubjects);
      }

      if (!librarySubjectIds.length && slotSubjects.length && code) {
        const catalogIds = await findCatalogSubjectIdsForClass(code, classNum);
        let fallbackIds = await filterToActiveCatalogSubjectIds(catalogIds);
        fallbackIds = await filterCatalogSubjectIdsByNames(fallbackIds, slotSubjects);
        librarySubjectIds = fallbackIds;
      }

      if (!librarySubjectIds.length && slotSubjects.length) {
        const Subject = (await import('../models/Subject.js')).default;
        const poolIds = await resolveLicensedClassSubjectIds(
          classDoc,
          schoolAssignments.length ? schoolAssignments : teacherAssignments,
        );
        const activePool = await filterToActiveCatalogSubjectIds(poolIds);
        const named = await Subject.find({ _id: { $in: activePool } })
          .select('_id name')
          .lean();
        librarySubjectIds = named
          .filter((row) => teacherSlotIncludesSubject(teacherSlot, row.name))
          .map((row) => row._id);
      }

      if (!librarySubjectIds.length) return null;

      if (subjectIdFilter) {
        const want = String(subjectIdFilter);
        if (!librarySubjectIds.some((id) => String(id) === want)) return null;
      }

      return {
        classNum,
        productCode: code,
        teacherSlot,
        librarySubjectIds,
      };
    };

    const jobs = [];
    const queueJob = (classDoc, classNum, productCode, teacherSlot) => {
      const code = normalizeProductCode(productCode) || '';
      const key = `${code}::${classNum}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      jobs.push({ classDoc, classNum, productCode: code, teacherSlot });
    };

    // One context per (product, class) so dual-product schools see both catalogs.
    for (const assignment of teacherAssignments) {
      const productCode = normalizeProductCode(assignment.productCode);
      for (const slot of assignment.classLicenses || []) {
        const classNum = normalizeClassNumberLabel(slot.classNumber);
        if (!classNum) continue;
        const classDoc = classes.find(
          (c) => normalizeClassNumberLabel(c.classNumber) === classNum,
        );
        if (!classDoc) continue;
        queueJob(classDoc, classNum, productCode, slot);
      }
    }

    // Legacy: class rows without explicit assignment slots
    if (!jobs.length) {
      for (const classDoc of classes) {
        const classNum = normalizeClassNumberLabel(classDoc.classNumber);
        if (!classNum) continue;

        const teacherSlot = isClassLicensedForTeacher(classNum, null, teacherAssignments);
        if (!teacherSlot) continue;
        if (!isClassLicensedByAssignments(classNum, teacherAssignments)) continue;

        const productCode =
          normalizeProductCode(classDoc.productCode) ||
          normalizeProductCode(
            teacherAssignments.find((row) =>
              (row.classLicenses || []).some(
                (s) => normalizeClassNumberLabel(s.classNumber) === classNum,
              ),
            )?.productCode,
          ) ||
          resolveProductCodeForClassNumber(classNum, schoolAssignments);

        queueJob(classDoc, classNum, productCode, teacherSlot);
      }
    }

    const built = await Promise.all(
      jobs.map(({ classDoc, classNum, productCode, teacherSlot }) =>
        buildOneContext(classDoc, classNum, productCode, teacherSlot),
      ),
    );
    for (const ctx of built) {
      if (ctx) contexts.push(ctx);
    }

    return contexts;
  };

  let contexts = await buildFromClasses(adminClasses);

  if (!contexts.length && schoolAssignments.length) {
    await syncLicensedCatalogSubjectsToAdminClasses(adminId, schoolAssignments);
    adminClasses = await loadAdminClasses();
    contexts = await buildFromClasses(adminClasses);
  }

  return contexts;
}

export async function loadTeacherAssignedLearningPathContents(teacherId, options = {}) {
  const { subjectIdFilter = null } = options;

  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) {
    return [];
  }

  const teacher = await Teacher.findById(teacherId)
    .select('adminId board productAssignments assignedClassIds subjects')
    .lean();
  if (!teacher?.adminId) return [];

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (!teacherAssignments.length) return [];

  const schoolAssignments = await getProductAssignmentsForAdmin(teacher.adminId);

  const { loadAdminAssignedLearningPathContents } = await import('./adminLearningPathContent.js');
  const adminRows = await loadAdminAssignedLearningPathContents(teacher.adminId, {
    subjectIdFilter,
    skipClassSync: true,
  });

  if (!adminRows.length) return [];

  const merged = [];

  for (const row of adminRows) {
    let classNum = normalizeClassNumberLabel(
      row.classNumber || row.subject?.classNumber || classLabelFromContent(row),
    );
    const rowProductCode = normalizeProductCode(row.productCode || row.subject?.productCode);
    const assignmentsToTry = rowProductCode
      ? teacherAssignments.filter((a) =>
          productCodesMatchCatalog(a.productCode, rowProductCode),
        )
      : teacherAssignments;

    let matchedSlot = null;
    let matchedProductCode = '';
    let matchedClassNum = classNum;

    if (isPathFolderRow(row)) {
      const hit = firstTeacherSlotForProduct(
        rowProductCode || assignmentsToTry[0]?.productCode,
        teacherAssignments,
      );
      if (hit) {
        matchedSlot = hit.slot;
        matchedProductCode = hit.productCode;
        matchedClassNum = classNum || hit.classNumber;
      }
    } else {
      for (const assignment of assignmentsToTry) {
        if (classNum) {
          const slot = isClassLicensedForTeacher(
            classNum,
            assignment.productCode,
            teacherAssignments,
          );
          if (!slot) continue;
          if (!teacherSlotIncludesSubjectName(slot, subjectNameFromRow(row))) {
            continue;
          }
          matchedSlot = slot;
          matchedProductCode = normalizeProductCode(assignment.productCode);
          break;
        }

        for (const slot of assignment.classLicenses || []) {
          const slotClass = normalizeClassNumberLabel(slot.classNumber);
          if (!slotClass) continue;
          if (!teacherSlotIncludesSubjectName(slot, subjectNameFromRow(row))) {
            continue;
          }
          const licensed = isClassLicensedForTeacher(
            slotClass,
            assignment.productCode,
            teacherAssignments,
          );
          if (!licensed) continue;
          matchedSlot = licensed;
          matchedProductCode = normalizeProductCode(assignment.productCode);
          matchedClassNum = slotClass;
          break;
        }
        if (matchedSlot) break;
      }
    }
    if (!matchedSlot) continue;

    merged.push({
      ...row,
      classNumber: matchedClassNum || classNum,
      productCode: matchedProductCode || rowProductCode || row.productCode,
      teacherClassLabel: matchedClassNum ? `Class ${matchedClassNum}` : row.teacherClassLabel,
    });
  }

  const bySubject = new Map();
  for (const row of merged) {
    const subj = row.subject;
    const sid = String(subj?._id || subj || 'unknown');
    if (!bySubject.has(sid)) {
      bySubject.set(sid, {
        _id: sid,
        name: subj?.name || subj?.code || 'Subject',
        classNumber: row.classNumber,
        productCode: row.productCode,
        vishwamEduContent: [],
      });
    }
    bySubject.get(sid).vishwamEduContent.push(row);
  }

  const { compareContentCatalogOrder } = await import('./catalogOrder.js');
  for (const group of bySubject.values()) {
    group.vishwamEduContent.sort(compareContentCatalogOrder);
  }

  return [...bySubject.values()];
}

/** Whether a school content row is visible to this teacher's class/subject assignments. */
export function teacherLearningPathRowMatchesAssignments(row, teacherAssignments) {
  let classNum = normalizeClassNumberLabel(
    row.classNumber || row.subject?.classNumber || classLabelFromContent(row),
  );
  const rowProductCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  const assignmentsToTry = rowProductCode
    ? teacherAssignments.filter((a) =>
        productCodesMatchCatalog(a.productCode, rowProductCode),
      )
    : teacherAssignments;

  if (isPathFolderRow(row)) {
    return teacherCanAccessPathFolderRow(row, teacherAssignments);
  }

  if (classNum) {
    for (const assignment of assignmentsToTry) {
      const slot = isClassLicensedForTeacher(classNum, assignment.productCode, teacherAssignments);
      if (!slot) continue;
      if (!teacherSlotIncludesSubjectName(slot, subjectNameFromRow(row))) {
        continue;
      }
      return true;
    }
    return false;
  }

  for (const assignment of assignmentsToTry) {
    for (const slot of assignment.classLicenses || []) {
      const slotClass = normalizeClassNumberLabel(slot.classNumber);
      if (!slotClass) continue;
      if (!teacherSlotIncludesSubjectName(slot, subjectNameFromRow(row))) {
        continue;
      }
      const licensed = isClassLicensedForTeacher(slotClass, assignment.productCode, teacherAssignments);
      if (!licensed) continue;
      return true;
    }
  }
  return false;
}

/** Content IDs visible to a teacher (lightweight — for period list filtering). */
export async function loadTeacherAllowedLearningPathContentIds(teacherId) {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) {
    return new Set();
  }

  const teacher = await Teacher.findById(teacherId).select('adminId productAssignments').lean();
  if (!teacher?.adminId) return new Set();

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (!teacherAssignments.length) return new Set();

  const { loadAdminAssignedLearningPathContents } = await import('./adminLearningPathContent.js');
  const adminRows = await loadAdminAssignedLearningPathContents(teacher.adminId, {
    idsOnly: true,
    skipClassSync: true,
  });

  const ids = new Set();
  for (const row of adminRows) {
    if (teacherLearningPathRowMatchesAssignments(row, teacherAssignments)) {
      ids.add(String(row._id));
    }
  }
  return ids;
}

/** Product periods visible to a teacher (scoped to assigned products + content access). */
export async function loadTeacherAssignedPeriods(teacherId, options = {}) {
  const { productCodeFilter = null } = options;

  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) {
    return [];
  }

  const teacher = await Teacher.findById(teacherId).select('adminId productAssignments').lean();
  if (!teacher?.adminId) return [];

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (!teacherAssignments.length) return [];

  const licensedCodes = [
    ...new Set(teacherAssignments.map((row) => normalizeProductCode(row.productCode)).filter(Boolean)),
  ];
  if (!licensedCodes.length) return [];

  let codes = licensedCodes;
  if (productCodeFilter) {
    const want = normalizeProductCode(productCodeFilter);
    if (!licensedCodes.includes(want)) return [];
    codes = [want];
  }

  const { listProductPeriodsForProductCodesFiltered } = await import(
    '../services/productPeriodService.js'
  );

  const allowedContentIds = await loadTeacherAllowedLearningPathContentIds(teacherId);
  if (!allowedContentIds.size) return [];

  return listProductPeriodsForProductCodesFiltered(codes, allowedContentIds, { listOnly: true });
}

/** Subject ids a teacher may access (profile, classes, and product assignments). */
export async function getTeacherLicensedLibrarySubjectIds(teacherId) {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) {
    return [];
  }

  const teacher = await Teacher.findById(teacherId)
    .select('adminId board productAssignments subjects assignedClassIds')
    .populate('subjects', '_id isActive')
    .lean();
  if (!teacher) return [];

  const idSet = new Set();
  const addId = (raw) => {
    if (raw == null) return;
    const id = raw._id != null ? raw._id : raw;
    const str = String(id);
    if (mongoose.Types.ObjectId.isValid(str)) idSet.add(str);
  };

  for (const subj of teacher.subjects || []) {
    if (subj && subj.isActive !== false) addId(subj);
  }

  const { getEffectiveTeacherSubjectObjectIds } = await import('./teacherSubjectScope.js');
  const teacherDoc = await Teacher.findById(teacherId).populate('subjects');
  const fromClasses = await getEffectiveTeacherSubjectObjectIds(teacherDoc);
  fromClasses.forEach((id) => addId(id));

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (teacherAssignments.length && teacher.adminId) {
    const schoolAssignments = await getProductAssignmentsForAdmin(teacher.adminId);
    const contexts = await buildTeacherContentContexts(
      teacher.adminId,
      teacherAssignments,
      schoolAssignments,
      null,
    );
    for (const ctx of contexts) {
      for (const id of ctx.librarySubjectIds || []) addId(id);
    }
  }

  return [...idSet]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));
}
