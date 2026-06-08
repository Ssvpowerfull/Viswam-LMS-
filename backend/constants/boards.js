import {
  isVishwamEduBoard,
  LEGACY_VISHWAM_EDU_BOARD,
  VISHWAM_EDU_BOARD,
} from './vishwamEdu.js';

/** Curriculum alignment (non–Vishwam Edu stored `board` and `curriculumBoard`). */
export const CURRICULUM_BOARDS = ['CBSE', 'STATE', 'SSC', 'ICSE', 'IB', 'CAMBRIDGE'];

/** Canonical school board codes (admin / teacher / content / exams). */
export const VALID_SCHOOL_BOARDS = [VISHWAM_EDU_BOARD, LEGACY_VISHWAM_EDU_BOARD, ...CURRICULUM_BOARDS];

export function isValidSchoolBoard(code) {
  if (code === undefined || code === null || code === '') return false;
  return VALID_SCHOOL_BOARDS.includes(String(code).toUpperCase().trim());
}

export function isValidCurriculumBoard(code) {
  if (code === undefined || code === null || code === '') return false;
  return CURRICULUM_BOARDS.includes(String(code).toUpperCase().trim());
}

/** True if `code` is a curriculum board stored on User.board (not Vishwam Edu). */
export function isStoredCurriculumBoard(code) {
  if (code === undefined || code === null || code === '') return false;
  return CURRICULUM_BOARDS.includes(String(code).toUpperCase().trim());
}

/**
 * Stored User.board: ASLI_EXCLUSIVE_SCHOOLS when Vishwam Edu; otherwise curriculum code.
 */
export function resolveAdminStoredBoard(isVishwamEduExclusive, curriculumBoard) {
  const c = String(curriculumBoard || '').toUpperCase().trim();
  const curriculum = isValidCurriculumBoard(c) ? c : 'CBSE';
  return isVishwamEduExclusive ? VISHWAM_EDU_BOARD : curriculum;
}

/** Uppercase board if valid, otherwise ASLI_EXCLUSIVE_SCHOOLS */
export function normalizeSchoolBoard(code) {
  let u = String(code ?? '').toUpperCase().trim();
  if (u === 'CBSC') u = 'CBSE';
  if (isVishwamEduBoard(u)) return VISHWAM_EDU_BOARD;
  return VALID_SCHOOL_BOARDS.includes(u) ? u : VISHWAM_EDU_BOARD;
}

/**
 * Human-facing curriculum board (CBSE, STATE, …) for profiles and school detail.
 * Prefers curriculumBoard; falls back to assigned admin when student row is stale.
 */
export function resolveUserDisplayBoard(user, assignedAdmin) {
  const u = user && typeof user === 'object' ? user : {};
  const a =
    assignedAdmin && typeof assignedAdmin === 'object' ? assignedAdmin : null;

  if (u.curriculumBoard && isValidCurriculumBoard(u.curriculumBoard)) {
    return String(u.curriculumBoard).toUpperCase().trim();
  }
  if (isStoredCurriculumBoard(u.board)) {
    return String(u.board).toUpperCase().trim();
  }
  if (a?.curriculumBoard && isValidCurriculumBoard(a.curriculumBoard)) {
    return String(a.curriculumBoard).toUpperCase().trim();
  }
  if (isStoredCurriculumBoard(a?.board)) {
    return String(a.board).toUpperCase().trim();
  }
  if (isVishwamEduBoard(u.board)) {
    return (
      (a?.curriculumBoard && isValidCurriculumBoard(a.curriculumBoard)
        ? String(a.curriculumBoard).toUpperCase().trim()
        : null) || 'CBSE'
    );
  }
  const fallback = String(u.board || a?.board || '').toUpperCase().trim();
  return isValidCurriculumBoard(fallback) ? fallback : fallback || '';
}
