import User from '../models/User.js';
import Class from '../models/Class.js';
import { getProductAssignmentsForAdmin } from '../services/productLicenseService.js';
import {
  normalizeClassNumberLabel,
  resolveStudentClassNumber,
  classLabelFromContent,
} from './studentClassContent.js';
import { rowMatchesLicensedAssignments } from './licensedPathScope.js';

async function resolveStudentClassDoc(student) {
  if (student.assignedClass) {
    if (typeof student.assignedClass === 'object' && student.assignedClass._id) {
      if (student.assignedClass.assignedSubjects !== undefined) {
        return student.assignedClass;
      }
      return Class.findById(student.assignedClass._id).populate('assignedSubjects');
    }
    return Class.findById(student.assignedClass).populate('assignedSubjects');
  }
  const aid = student.assignedAdmin?._id || student.assignedAdmin;
  if (student.classNumber && student.classNumber !== 'Unassigned' && aid) {
    return Class.findOne({
      classNumber: student.classNumber,
      assignedAdmin: aid,
      isActive: true,
    }).populate('assignedSubjects');
  }
  return null;
}

/** Flat learning-path rows for a student's class (My Programs browse). */
export async function loadStudentLearningPathContents(userId) {
  const student = await User.findById(userId)
    .populate('assignedAdmin', '_id board')
    .populate('assignedClass', 'classNumber assignedSubjects productCode')
    .lean();

  if (!student || student.role !== 'student') return [];

  const adminId = student.assignedAdmin?._id || student.assignedAdmin;
  if (!adminId) return [];

  const studentClassDoc = await resolveStudentClassDoc(student);
  const classNum = resolveStudentClassNumber(student, studentClassDoc);
  const wantClass = classNum ? normalizeClassNumberLabel(classNum) : '';

  const { loadAdminAssignedLearningPathContents } = await import('./adminLearningPathContent.js');
  const assignments = await getProductAssignmentsForAdmin(adminId);
  if (!assignments.length) return [];

  // Load only this student's class scope — avoid school-wide catalog then filter.
  const rows = await loadAdminAssignedLearningPathContents(adminId, {
    skipClassSync: true,
    classNumberFilter: wantClass || null,
  });

  if (!wantClass) {
    return rows.filter((row) => rowMatchesLicensedAssignments(row, assignments));
  }

  return rows.filter((row) => {
    const rowClass = normalizeClassNumberLabel(
      row.classNumber || row.subject?.classNumber || classLabelFromContent(row),
    );
    if (rowClass) return rowClass === wantClass;
    if (row.pathTopicFolderId) {
      return rowMatchesLicensedAssignments(row, assignments, { classNumber: wantClass });
    }
    // Untagged rows are product-wide — keep them visible.
    return true;
  });
}
