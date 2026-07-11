import User from '../models/User.js';
import Class from '../models/Class.js';
import {
  normalizeClassNumberLabel,
  resolveStudentClassNumber,
  classLabelFromContent,
} from './studentClassContent.js';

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
  const rows = await loadAdminAssignedLearningPathContents(adminId, { skipClassSync: true });

  if (!wantClass) return rows;

  return rows.filter((row) => {
    if (row.pathTopicFolderId) {
      const rowClass = normalizeClassNumberLabel(
        row.classNumber || row.subject?.classNumber || classLabelFromContent(row),
      );
      if (!rowClass) return true;
      return rowClass === wantClass;
    }
    const rowClass = normalizeClassNumberLabel(
      row.classNumber || row.subject?.classNumber,
    );
    return !rowClass || rowClass === wantClass;
  });
}
