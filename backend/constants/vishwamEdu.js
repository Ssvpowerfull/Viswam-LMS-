/** Vishwam Edu program (legacy stored board: ASLI_EXCLUSIVE_SCHOOLS). */
export const VISHWAM_EDU_BOARD = 'VISHWAM_EDU';

/** @deprecated Legacy Mongo board code — still read for existing schools. */
export const LEGACY_VISHWAM_EDU_BOARD = 'ASLI_EXCLUSIVE_SCHOOLS';

export function isVishwamEduBoard(code) {
  const b = String(code ?? '').toUpperCase().trim();
  return b === VISHWAM_EDU_BOARD || b === LEGACY_VISHWAM_EDU_BOARD;
}

/** Mongo field name on User / School (legacy key — not renamed in DB). */
export const VISHWAM_EDU_EXCLUSIVE_DB_FIELD = 'isAsliPrepExclusive';

export function readVishwamEduExclusiveFlag(doc) {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.isVishwamEduExclusive === true) return true;
  if (doc.isAsliPrepExclusive === true) return true;
  return false;
}
