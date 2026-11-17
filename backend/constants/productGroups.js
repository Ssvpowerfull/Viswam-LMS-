/**
 * Superadmin product family / grouping labels.
 * Used to cluster catalog products (e.g. Risers, Winners) in Superadmin + OMR pickers.
 */
export const PRODUCT_GROUP_OPTIONS = [
  'Risers',
  'Winners',
  'Prime',
  'Abacus',
  'EEL',
  'Vedic Math',
  'Brain Bytes',
  'Financial Literacy',
  'Reasoning & Aptitude',
  'CBA',
  'Vocational Courses',
  'Edutalks',
  'Other',
];

/** Groups that skip school/user assignment and appear on every Admin/Teacher/Student dashboard. */
export const OPEN_ACCESS_PRODUCT_GROUPS = ['Vocational Courses', 'Edutalks'];

/** Licensed curriculum groups shown in the main Super Admin “Add product” form. */
export const CURRICULUM_PRODUCT_GROUP_OPTIONS = PRODUCT_GROUP_OPTIONS.filter(
  (g) => !OPEN_ACCESS_PRODUCT_GROUPS.includes(g),
);

/** Dashboard poster artwork for open-access (and catalog) products. */
export const PRODUCT_POSTER_SIZE_HINT =
  'Required size: 600 × 800 px (3:4 portrait). JPG or PNG, max 5 MB.';

/** Map PLATFORM_PRODUCT_CATALOG keys → Superadmin product group. */
export const CATALOG_KEY_TO_PRODUCT_GROUP = {
  iit_risers: 'Risers',
  iit_winners: 'Winners',
  iit_prime: 'Prime',
  abacus: 'Abacus',
  eel: 'EEL',
  vedic_math: 'Vedic Math',
  brain_bytes: 'Brain Bytes',
  financial_literacy: 'Financial Literacy',
  reasoning_aptitude: 'Reasoning & Aptitude',
  cba: 'CBA',
};

export function normalizeProductGroup(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const hit = PRODUCT_GROUP_OPTIONS.find(
    (g) => g.toLowerCase() === raw.toLowerCase(),
  );
  return hit || raw;
}

export function isOpenAccessProductGroup(value) {
  const group = normalizeProductGroup(value);
  if (!group) return false;
  return OPEN_ACCESS_PRODUCT_GROUPS.some((g) => g.toLowerCase() === group.toLowerCase());
}

export function isOpenAccessProduct(product) {
  if (!product) return false;
  if (product.openAccess === true) return true;
  return isOpenAccessProductGroup(product.productGroup);
}
