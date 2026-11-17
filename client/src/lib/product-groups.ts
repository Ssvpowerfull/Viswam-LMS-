/**
 * Superadmin product family / grouping labels.
 * Keep in sync with backend/constants/productGroups.js
 */
export const PRODUCT_GROUP_OPTIONS = [
  "Risers",
  "Winners",
  "Prime",
  "Abacus",
  "EEL",
  "Vedic Math",
  "Brain Bytes",
  "Financial Literacy",
  "Reasoning & Aptitude",
  "CBA",
  "Vocational Courses",
  "Edutalks",
  "Other",
] as const;

export type ProductGroup = (typeof PRODUCT_GROUP_OPTIONS)[number] | (string & {});

/** Groups that skip school/user assignment and appear on every Admin/Teacher/Student dashboard. */
export const OPEN_ACCESS_PRODUCT_GROUPS = ["Vocational Courses", "Edutalks"] as const;

export type OpenAccessProductGroup = (typeof OPEN_ACCESS_PRODUCT_GROUPS)[number];

/** Licensed curriculum groups shown in the main Super Admin “Add product” form. */
export const CURRICULUM_PRODUCT_GROUP_OPTIONS = PRODUCT_GROUP_OPTIONS.filter(
  (g) => !(OPEN_ACCESS_PRODUCT_GROUPS as readonly string[]).includes(g),
);

/** Dashboard poster artwork for Vocational Courses, Edutalks, and other catalog products. */
export const PRODUCT_POSTER_SIZE_HINT =
  "Required size: 600 × 800 px (3:4 portrait). JPG or PNG, max 5 MB.";

export const CATALOG_KEY_TO_PRODUCT_GROUP: Record<string, ProductGroup> = {
  iit_risers: "Risers",
  iit_winners: "Winners",
  iit_prime: "Prime",
  abacus: "Abacus",
  eel: "EEL",
  vedic_math: "Vedic Math",
  brain_bytes: "Brain Bytes",
  financial_literacy: "Financial Literacy",
  reasoning_aptitude: "Reasoning & Aptitude",
  cba: "CBA",
};

export function normalizeProductGroup(value?: string | null): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const hit = PRODUCT_GROUP_OPTIONS.find((g) => g.toLowerCase() === raw.toLowerCase());
  return hit || raw;
}

export function isOpenAccessProductGroup(value?: string | null): boolean {
  const group = normalizeProductGroup(value);
  if (!group) return false;
  return OPEN_ACCESS_PRODUCT_GROUPS.some((g) => g.toLowerCase() === group.toLowerCase());
}

export function isOpenAccessProduct(product?: {
  openAccess?: boolean;
  productGroup?: string | null;
} | null): boolean {
  if (!product) return false;
  if (product.openAccess === true) return true;
  return isOpenAccessProductGroup(product.productGroup);
}

export function licensableProducts<T extends { openAccess?: boolean; productGroup?: string | null }>(
  products: T[],
): T[] {
  return products.filter((p) => !isOpenAccessProduct(p));
}
