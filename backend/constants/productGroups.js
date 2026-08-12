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
  'Other',
];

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
};

export function normalizeProductGroup(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const hit = PRODUCT_GROUP_OPTIONS.find(
    (g) => g.toLowerCase() === raw.toLowerCase(),
  );
  return hit || raw;
}
