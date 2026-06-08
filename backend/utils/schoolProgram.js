import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { resolveUserDisplayBoard } from '../constants/boards.js';
import {
  isVishwamEduBoard,
  LEGACY_VISHWAM_EDU_BOARD,
  readVishwamEduExclusiveFlag,
  VISHWAM_EDU_BOARD,
  VISHWAM_EDU_EXCLUSIVE_DB_FIELD,
} from '../constants/vishwamEdu.js';

const VED_FLAG = VISHWAM_EDU_EXCLUSIVE_DB_FIELD;

/** All content types (Vishwam Edu schools). */
export const ALL_CONTENT_TYPES = ['Video', 'Audio', 'TextBook', 'Workbook', 'Material', 'Homework'];

/** Normal / curriculum schools (CBSE, STATE, etc.) — not used for super-admin uploads. */
export const NORMAL_SCHOOL_CONTENT_TYPES = ['Audio', 'TextBook', 'Homework'];

export function resolveIsVishwamEduExclusive(user, assignedAdmin) {
  const u = user && typeof user === 'object' ? user : null;
  const a = assignedAdmin && typeof assignedAdmin === 'object' ? assignedAdmin : null;
  if (readVishwamEduExclusiveFlag(u)) return true;
  if (readVishwamEduExclusiveFlag(a)) return true;
  if (u?.role === 'admin' && isVishwamEduBoard(u?.board)) return true;
  if (isVishwamEduBoard(a?.board)) return true;
  return false;
}

/** Allowed types for a school program (student / teacher / school admin views only). */
export function getAllowedContentTypes(isVishwamEduExclusive) {
  return isVishwamEduExclusive ? [...ALL_CONTENT_TYPES] : [...NORMAL_SCHOOL_CONTENT_TYPES];
}

export function isAllowedContentType(type, isVishwamEduExclusive) {
  const allowed = new Set(getAllowedContentTypes(isVishwamEduExclusive));
  return allowed.has(String(type || '').trim());
}

/** Drop disallowed content types for the school program (consumer APIs only). */
export function filterContentsBySchoolProgram(contents, isVishwamEduExclusive) {
  if (!Array.isArray(contents)) return [];
  if (isVishwamEduExclusive) return contents.filter((row) => isAllowedContentType(row?.type, true));
  return contents.filter((row) => isAllowedContentType(row?.type, false));
}

/**
 * Vishwam Edu students: keep content whose board matches curriculum + Vishwam Edu hub.
 */
export function filterContentsByBoardForVishwamEdu(contents, curriculumBoard) {
  if (!Array.isArray(contents)) return [];
  const curriculum = String(curriculumBoard || 'CBSE').toUpperCase().trim();
  const allowed = new Set([curriculum, VISHWAM_EDU_BOARD, LEGACY_VISHWAM_EDU_BOARD]);
  return contents.filter((row) => {
    const contentBoard = String(row?.board || '').toUpperCase().trim();
    const subjectBoard = String(row?.subject?.board || '').toUpperCase().trim();
    const board = contentBoard || subjectBoard;
    if (!board) return true;
    return allowed.has(board);
  });
}

export function applySchoolProgramContentFilters(contents, { isVishwamEduExclusive, curriculumBoard }) {
  let rows = filterContentsBySchoolProgram(contents, isVishwamEduExclusive);
  if (isVishwamEduExclusive) {
    rows = filterContentsByBoardForVishwamEdu(rows, curriculumBoard);
  }
  return rows;
}

export async function getStudentSchoolProgramContext(userId) {
  const student = await User.findById(userId)
    .populate('assignedAdmin', `board curriculumBoard ${VED_FLAG}`)
    .lean();
  if (!student) {
    return { isVishwamEduExclusive: false, curriculumBoard: 'CBSE', adminBoard: '' };
  }
  const isVishwamEduExclusive = resolveIsVishwamEduExclusive(student, student.assignedAdmin);
  const curriculumBoard = resolveUserDisplayBoard(student, student.assignedAdmin) || 'CBSE';
  const adminBoard = student.assignedAdmin?.board || student.board || '';
  return { isVishwamEduExclusive, curriculumBoard, adminBoard };
}

export async function getTeacherSchoolProgramContext(teacherId) {
  const teacher = await Teacher.findById(teacherId).select('adminId board').lean();
  let admin = null;
  if (teacher?.adminId) {
    admin = await User.findById(teacher.adminId)
      .select(`board curriculumBoard ${VED_FLAG} schoolName`)
      .lean();
  }
  const teacherCtx = teacher ? { board: teacher.board, isVishwamEduExclusive: false } : null;
  const isVishwamEduExclusive = resolveIsVishwamEduExclusive(teacherCtx, admin);
  const curriculumBoard =
    admin?.curriculumBoard ||
    (admin?.board && !isVishwamEduBoard(admin.board) ? admin.board : '') ||
    (teacher?.board && !isVishwamEduBoard(teacher.board) ? teacher.board : '') ||
    'CBSE';
  const displayBoard =
    resolveUserDisplayBoard(teacherCtx, admin) ||
    resolveUserDisplayBoard(admin, null) ||
    curriculumBoard ||
    'CBSE';
  return {
    isVishwamEduExclusive,
    curriculumBoard: displayBoard,
    adminBoard: admin?.board || teacher?.board || '',
  };
}

/** @deprecated Use resolveIsVishwamEduExclusive */
export const resolveIsAsliPrepExclusive = resolveIsVishwamEduExclusive;

export async function getAdminSchoolProgramContext(adminId) {
  const admin = await User.findById(adminId)
    .select(`board curriculumBoard ${VED_FLAG}`)
    .lean();
  if (!admin) {
    return { isVishwamEduExclusive: false, curriculumBoard: 'CBSE', adminBoard: '' };
  }
  const isVishwamEduExclusive = resolveIsVishwamEduExclusive(admin, null);
  const curriculumBoard = resolveUserDisplayBoard(admin, null) || 'CBSE';
  return {
    isVishwamEduExclusive,
    curriculumBoard,
    adminBoard: admin.board || '',
  };
}
