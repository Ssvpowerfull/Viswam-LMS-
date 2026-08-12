/**
 * Superadmin product family / grouping labels.
 * Keep in sync with backend/constants/productGroups.js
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
] as const;

export type ProductGroup = (typeof PRODUCT_GROUP_OPTIONS)[number] | (string & {});

export const CATALOG_KEY_TO_PRODUCT_GROUP: Record<string, ProductGroup> = {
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

export function normalizeProductGroup(value?: string | null): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const hit = PRODUCT_GROUP_OPTIONS.find((g) => g.toLowerCase() === raw.toLowerCase());
  return hit || raw;
}
