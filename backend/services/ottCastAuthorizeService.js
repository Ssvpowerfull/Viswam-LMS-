import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Content from '../models/Content.js';
import { assertSchoolOttAccess, getOttRestrictionsForAdmin } from './ottRestrictionService.js';
import { getOttRestrictionsForStudent, studentCanAccessOttContent, buildStudentOttContext, resolveSchoolForStudent } from '../utils/studentOttAccess.js';

async function loadContent(contentId) {
  if (!contentId) return null;
  const content = await Content.findById(contentId).lean();
  if (!content) {
    const err = new Error('Video not found');
    err.status = 404;
    throw err;
  }
  return content;
}

export async function authorizeOttCast({ role, userId, contentId }) {
  let restrictions;
  if (role === 'student') {
    const student = await User.findById(userId).populate('assignedAdmin', 'schoolId board').lean();
    if (!student || student.role !== 'student') {
      throw Object.assign(new Error('Student only'), { status: 403 });
    }
    restrictions = await getOttRestrictionsForStudent(student);
    assertSchoolOttAccess(restrictions, 'cast');
    const content = await loadContent(contentId);
    if (content) {
      const { resolveStudentClassDoc } = await import('../utils/studentClassSubjects.js');
      const { resolveStudentSubjectIdsForLibrary, resolveStudentContentBoard } = await import('../utils/studentLibraryContents.js');
      const { resolveSubjectContentIdsMany } = await import('../utils/resolveSubjectContentIds.js');
      const studentClassDoc = await resolveStudentClassDoc(student);
      const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(student, studentClassDoc);
      const boardUpper = resolveStudentContentBoard(student, student?.assignedAdmin?.board);
      const contentSubjectIds = librarySubjectIds.length
        ? await resolveSubjectContentIdsMany(librarySubjectIds, { board: boardUpper })
        : [];
      const ottCtx = await buildStudentOttContext(student, studentClassDoc, librarySubjectIds, contentSubjectIds);
      if (!studentCanAccessOttContent(content, ottCtx, restrictions)) {
        throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
      }
      await resolveSchoolForStudent(student);
    }
  } else if (role === 'teacher') {
    const teacher = await Teacher.findById(userId).select('adminId').lean();
    if (!teacher?.adminId) throw Object.assign(new Error('Teacher school not linked'), { status: 403 });
    restrictions = await getOttRestrictionsForAdmin(teacher.adminId);
    assertSchoolOttAccess(restrictions, 'cast');
    if (contentId) {
      const { teacherCanAccessOttContent } = await import('./ottDownloadService.js');
      if (!(await teacherCanAccessOttContent(userId, contentId))) {
        throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
      }
    }
  } else if (role === 'admin') {
    restrictions = await getOttRestrictionsForAdmin(userId);
    assertSchoolOttAccess(restrictions, 'cast');
    await loadContent(contentId);
  } else {
    throw Object.assign(new Error('Casting is not available for this account'), { status: 403 });
  }

  return {
    allowCastingEnabled: true,
    screenProtectionEnabled: restrictions.screenProtectionEnabled !== false,
  };
}
