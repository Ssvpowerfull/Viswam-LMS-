import mongoose from 'mongoose';
import Content from '../models/Content.js';
import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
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
} from './licensedCatalogSubjects.js';
import {
  normalizeClassNumberLabel,
  filterContentsForStudentClass,
} from './studentClassContent.js';
import { resolveStudentContentBoard } from './studentLibraryContents.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
  filterToActiveCatalogSubjectIds,
} from './activeCatalog.js';
import { resolveSubjectContentIdsMany } from './resolveSubjectContentIds.js';
import { filterLearningContentsStrict } from './studentOttAccess.js';

function productCodeMatchesRow(productCode, row) {
  if (!productCode) return true;
  const code = normalizeProductCode(productCode);
  const rowCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  if (!rowCode) return true;
  return rowCode === code;
}

function subjectNameFromRow(row) {
  const subj = row?.subject;
  if (!subj) return '';
  if (typeof subj === 'object') return String(subj.name || subj.code || '').trim();
  return '';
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

    for (const classDoc of classes) {
      const classNum = normalizeClassNumberLabel(classDoc.classNumber);
      if (!classNum) continue;

      const teacherSlot = isClassLicensedForTeacher(classNum, null, teacherAssignments);
      if (!teacherSlot) continue;
      if (!isClassLicensedByAssignments(classNum, teacherAssignments)) continue;

      const productCode =
        normalizeProductCode(
          teacherAssignments.find((row) =>
            (row.classLicenses || []).some(
              (slot) => normalizeClassNumberLabel(slot.classNumber) === classNum,
            ),
          )?.productCode,
        ) ||
        normalizeProductCode(classDoc.productCode) ||
        resolveProductCodeForClassNumber(classNum, schoolAssignments);

      let librarySubjectIds = await resolveLicensedClassSubjectIds(
        classDoc,
        schoolAssignments.length ? schoolAssignments : teacherAssignments,
      );
      librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

      const slotSubjects = (teacherSlot.subjects || []).map((s) => String(s).trim()).filter(Boolean);
      if (slotSubjects.length) {
        librarySubjectIds = await filterCatalogSubjectIdsByNames(librarySubjectIds, slotSubjects);
      }

      if (!librarySubjectIds.length) continue;

      if (subjectIdFilter) {
        const want = String(subjectIdFilter);
        if (!librarySubjectIds.some((id) => String(id) === want)) continue;
      }

      contexts.push({
        classNum,
        productCode: productCode || '',
        teacherSlot,
        librarySubjectIds,
      });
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

/**
 * Learning-path + textbook content visible to a teacher based on product assignments.
 */
export async function loadTeacherAssignedLearningPathContents(teacherId, options = {}) {
  const { subjectIdFilter = null } = options;

  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) {
    return [];
  }

  const teacher = await Teacher.findById(teacherId)
    .select('adminId board productAssignments subjects')
    .lean();
  if (!teacher?.adminId) return [];

  const admin = await User.findById(teacher.adminId)
    .select('board curriculumBoard isAsliPrepExclusive')
    .lean();
  if (!admin) return [];

  const teacherAssignments = await getTeacherProductAssignments(teacher);
  if (!teacherAssignments.length) return [];

  const schoolAssignments = await getProductAssignmentsForAdmin(teacher.adminId);
  const boardUpper = resolveStudentContentBoard(admin, teacher.board || admin.board);

  const contexts = await buildTeacherContentContexts(
    teacher.adminId,
    teacherAssignments,
    schoolAssignments,
    subjectIdFilter,
  );

  if (!contexts.length) return [];

  const enrichedContexts = [];

  for (const ctx of contexts) {
    const contentSubjectIds = await resolveSubjectContentIdsMany(ctx.librarySubjectIds, {
      board: boardUpper,
    });
    const queryIds = contentSubjectIds.length ? contentSubjectIds : ctx.librarySubjectIds;
    const activeIdSet = buildActiveSubjectIdSet(queryIds);

    enrichedContexts.push({
      ...ctx,
      queryIds,
      activeIdSet,
    });
  }

  const allQueryOids = [
    ...new Set(
      enrichedContexts.flatMap((ctx) => ctx.queryIds.map((id) => String(id))),
    ),
  ]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (!allQueryOids.length) return [];

  const allRows = await Content.find({
    subject: { $in: allQueryOids },
    isActive: true,
    $or: [
      { contentChannel: 'learning_path' },
      { contentChannel: 'curriculum' },
      { contentChannel: 'ott' },
      { contentChannel: { $exists: false } },
      { contentChannel: null },
    ],
  })
    .populate('subject', '_id name code classNumber productCode isActive')
    .sort({ order: 1, createdAt: -1 })
    .limit(800)
    .lean();

  const merged = [];

  for (const ctx of enrichedContexts) {
    const queryIdSet = new Set(ctx.queryIds.map((id) => String(id)));
    let rows = allRows.filter((row) => {
      const sid = String(row.subject?._id || row.subject || '');
      return queryIdSet.has(sid);
    });

    rows = filterContentRowsForActiveCatalog(rows, ctx.activeIdSet);
    rows = filterContentsForStudentClass(rows, ctx.classNum, ctx.librarySubjectIds);
    rows = filterLearningContentsStrict(rows, ctx.classNum, ctx.librarySubjectIds);
    rows = rows.filter((row) => productCodeMatchesRow(ctx.productCode, row));
    rows = rows.filter((row) =>
      teacherSlotIncludesSubject(ctx.teacherSlot, subjectNameFromRow(row)),
    );

    for (const row of rows) {
      merged.push({
        ...row,
        classNumber: ctx.classNum,
        productCode: ctx.productCode,
        teacherClassLabel: `Class ${ctx.classNum}`,
      });
    }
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
        asliPrepContent: [],
      });
    }
    bySubject.get(sid).asliPrepContent.push(row);
  }

  return [...bySubject.values()];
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

  const teacherAssignments = await getTeacherProductAssignments(teacher);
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
