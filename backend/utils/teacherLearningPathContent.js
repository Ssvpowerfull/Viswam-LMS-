import mongoose from 'mongoose';
import Content from '../models/Content.js';
import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  getTeacherProductAssignments,
  isClassLicensedForTeacher,
  teacherSlotIncludesSubject,
} from '../services/teacherProductScope.js';
import {
  isClassLicensedByAssignments,
  resolveLicensedClassSubjectIds,
} from './licensedCatalogSubjects.js';
import { normalizeClassNumberLabel } from './studentClassContent.js';
import { resolveStudentContentBoard } from './studentLibraryContents.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
  filterToActiveCatalogSubjectIds,
} from './activeCatalog.js';
import { resolveSubjectContentIdsMany } from './resolveSubjectContentIds.js';
import { filterLearningContentsStrict } from './studentOttAccess.js';
import { filterContentsForStudentClass } from './studentClassContent.js';

function subjectNameFromRow(row) {
  const subj = row?.subject;
  if (!subj) return '';
  if (typeof subj === 'object') return String(subj.name || subj.code || '').trim();
  return '';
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

  const Class = (await import('../models/Class.js')).default;
  const boardUpper = resolveStudentContentBoard(admin, teacher.board || admin.board);

  const adminClasses = await Class.find({
    assignedAdmin: teacher.adminId,
    isActive: { $ne: false },
  })
    .select('_id classNumber assignedSubjects productCode')
    .populate('assignedSubjects', '_id name code isActive productCode classNumber')
    .lean();

  const contexts = [];

  for (const classDoc of adminClasses) {
    const classNum = normalizeClassNumberLabel(classDoc.classNumber);
    if (!classNum) continue;

    const productCode =
      normalizeProductCode(classDoc.productCode) ||
      teacherAssignments.find((row) =>
        (row.classLicenses || []).some(
          (s) => String(s.classNumber) === classNum,
        ),
      )?.productCode;

    const teacherSlot = isClassLicensedForTeacher(classNum, productCode, teacherAssignments);
    if (!teacherSlot) continue;
    if (!isClassLicensedByAssignments(classNum, teacherAssignments)) continue;

    let librarySubjectIds = await resolveLicensedClassSubjectIds(classDoc, teacherAssignments);
    librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

    const classSubjects = (classDoc.assignedSubjects || []).filter((subj) => {
      if (!subj || subj.isActive === false) return false;
      const name = String(subj.name || subj.code || '').trim();
      return teacherSlotIncludesSubject(teacherSlot, name);
    });

    if (classSubjects.length) {
      librarySubjectIds = [
        ...new Set([
          ...librarySubjectIds.map(String),
          ...classSubjects.map((s) => String(s._id)),
        ]),
      ];
    }

    if (!librarySubjectIds.length) continue;

    if (subjectIdFilter) {
      const want = String(subjectIdFilter);
      if (!librarySubjectIds.some((id) => String(id) === want)) continue;
    }

    const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
      board: boardUpper,
    });
    const queryIds = contentSubjectIds.length ? contentSubjectIds : librarySubjectIds;
    const activeIdSet = buildActiveSubjectIdSet(queryIds);

    contexts.push({
      classNum,
      productCode: productCode || '',
      teacherSlot,
      librarySubjectIds,
      queryIds,
      activeIdSet,
      classSubjects,
    });
  }

  const allRows = [];

  for (const ctx of contexts) {
    const contents = await Content.find({
      subject: { $in: ctx.queryIds },
      isActive: true,
      contentChannel: { $in: ['learning_path', 'curriculum', 'ott', null, ''] },
    })
      .populate('subject', '_id name code classNumber productCode isActive')
      .sort({ order: 1, createdAt: -1 })
      .limit(400)
      .lean();

    let rows = filterContentRowsForActiveCatalog(contents, ctx.activeIdSet);
    rows = filterContentsForStudentClass(rows, ctx.classNum);
    rows = filterLearningContentsStrict(rows, admin, { classNumber: ctx.classNum });

    rows = rows.filter((row) => {
      const name = subjectNameFromRow(row);
      return teacherSlotIncludesSubject(ctx.teacherSlot, name);
    });

    for (const row of rows) {
      allRows.push({
        ...row,
        classNumber: ctx.classNum,
        productCode: ctx.productCode,
        teacherClassLabel: `Class ${ctx.classNum}`,
      });
    }
  }

  const bySubject = new Map();
  for (const row of allRows) {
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
