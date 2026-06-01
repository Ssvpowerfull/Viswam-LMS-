/** Default catalog — seeded on startup if empty. */
export const DEFAULT_PRODUCTS = [
  {
    code: 'MATH_WORKBOOK_G6',
    name: 'Mathematics Workbook — Grade 6',
    description: 'Printed mathematics workbook sold per class strength.',
    isPremium: false,
    allowedContentTypes: ['TextBook', 'Workbook', 'Homework'],
    sortOrder: 1,
  },
  {
    code: 'SCIENCE_TEXTBOOK_G7',
    name: 'Science Textbook — Grade 7',
    description: 'Science textbook package for middle school classes.',
    isPremium: false,
    allowedContentTypes: ['TextBook', 'Material', 'Homework'],
    sortOrder: 2,
  },
  {
    code: 'ABACUS_LEVEL1',
    name: 'Abacus Level 1 Book',
    description: 'Abacus course book — sold with fixed class member count.',
    isPremium: false,
    allowedContentTypes: ['TextBook', 'Workbook', 'Video'],
    sortOrder: 3,
  },
  {
    code: 'ENGLISH_READER_G5',
    name: 'English Reader — Grade 5',
    description: 'English reader book for primary classes.',
    isPremium: false,
    allowedContentTypes: ['TextBook', 'Audio', 'Homework'],
    sortOrder: 4,
  },
];

/** Legacy Mongo `board` field → product code */
export const LEGACY_BOARD_TO_PRODUCT = {
  ASLI_EXCLUSIVE_SCHOOLS: 'VISWAM_PREP',
  CBSE: 'VISWAM_SCHOOL',
  STATE: 'VISWAM_SCHOOL',
  SSC: 'VISWAM_SCHOOL',
  ICSE: 'VISWAM_SCHOOL',
  IB: 'VISWAM_SCHOOL',
  CAMBRIDGE: 'VISWAM_SCHOOL',
};

export const PRODUCT_TO_LEGACY_BOARD = {
  VISWAM_PREP: 'ASLI_EXCLUSIVE_SCHOOLS',
  VISWAM_SCHOOL: 'CBSE',
};

export function normalizeProductCode(code) {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

export function legacyBoardToProductCode(board) {
  const u = normalizeProductCode(board);
  return LEGACY_BOARD_TO_PRODUCT[u] || u || 'VISWAM_PREP';
}

export function productCodeToLegacyBoard(productCode) {
  const p = normalizeProductCode(productCode);
  return PRODUCT_TO_LEGACY_BOARD[p] || p;
}

export function resolvePrimaryProductCode(entity) {
  if (!entity) return 'MATH_WORKBOOK_G6';
  if (entity.primaryProductCode) {
    return normalizeProductCode(entity.primaryProductCode);
  }
  if (Array.isArray(entity.productCodes) && entity.productCodes.length) {
    return normalizeProductCode(entity.productCodes[0]);
  }
  if (entity.board) {
    return legacyBoardToProductCode(entity.board);
  }
  return 'VISWAM_PREP';
}
