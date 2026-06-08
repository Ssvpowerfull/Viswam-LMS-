/**
 * School program content rules for students, teachers, and school admins only.
 * Super Admin content management does NOT use these filters — all types are allowed there.
 */
export type ContentTypeName =
  | 'Video'
  | 'Audio'
  | 'TextBook'
  | 'Workbook'
  | 'Material'
  | 'Homework';

export const ALL_CONTENT_TYPES: ContentTypeName[] = [
  'Video',
  'Audio',
  'TextBook',
  'Workbook',
  'Material',
  'Homework',
];

/** Curriculum / normal schools (when isVishwamEduExclusive is false). */
export const NORMAL_SCHOOL_CONTENT_TYPES: ContentTypeName[] = [
  'Audio',
  'TextBook',
  'Homework',
];

function isVishwamEduBoardCode(board?: string): boolean {
  const b = String(board || '').toUpperCase();
  return b === 'VISHWAM_EDU' || b === 'ASLI_EXCLUSIVE_SCHOOLS';
}

export function resolveIsVishwamEduExclusive(user?: {
  isVishwamEduExclusive?: boolean;
  /** @deprecated legacy API field */
  isAsliPrepExclusive?: boolean;
  board?: string;
  assignedAdmin?: {
    isVishwamEduExclusive?: boolean;
    isAsliPrepExclusive?: boolean;
    board?: string;
  };
} | null): boolean {
  if (!user) return false;
  if (user.isVishwamEduExclusive === true || user.isAsliPrepExclusive === true) return true;
  if (user.assignedAdmin?.isVishwamEduExclusive === true) return true;
  if (user.assignedAdmin?.isAsliPrepExclusive === true) return true;
  if (isVishwamEduBoardCode(user.board)) return true;
  if (isVishwamEduBoardCode(user.assignedAdmin?.board)) return true;
  return false;
}

/** @deprecated Use resolveIsVishwamEduExclusive */
export const resolveIsAsliPrepExclusive = resolveIsVishwamEduExclusive;

/** Types a student/teacher/school admin may browse — based on school program, not subject board. */
export function getAllowedContentTypes(isVishwamEduExclusive: boolean): ContentTypeName[] {
  return isVishwamEduExclusive ? [...ALL_CONTENT_TYPES] : [...NORMAL_SCHOOL_CONTENT_TYPES];
}

export function isAllowedContentType(
  type: string | undefined,
  isVishwamEduExclusive: boolean,
): boolean {
  return getAllowedContentTypes(isVishwamEduExclusive).includes(
    String(type || '').trim() as ContentTypeName,
  );
}

export function filterContentsBySchoolProgram<T extends { type?: string }>(
  contents: T[],
  isVishwamEduExclusive: boolean,
): T[] {
  if (!Array.isArray(contents)) return [];
  return contents.filter((row) => isAllowedContentType(row?.type, isVishwamEduExclusive));
}

const CURRICULUM_BOARDS = ['CBSE', 'STATE', 'SSC', 'ICSE', 'IB', 'CAMBRIDGE'] as const;

function isCurriculumBoardCode(code: string): boolean {
  return (CURRICULUM_BOARDS as readonly string[]).includes(code);
}
