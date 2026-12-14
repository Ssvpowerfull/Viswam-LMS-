import { getProductClassNumbers, type Product } from '@/src/lib/super-admin/products';
import { isOpenAccessProduct } from '@/src/lib/product-groups';

export function isAbacusProductRef(codeOrProduct: string | Product): boolean;
export function isAbacusProductRef(codeOrName?: string, name?: string): boolean;
export function isAbacusProductRef(codeOrProduct?: string | Product, name?: string): boolean {
  if (name !== undefined) {
    return /abacus/i.test(`${codeOrProduct || ''} ${name || ''}`);
  }
  if (typeof codeOrProduct === 'object') {
    return /abacus/i.test(`${codeOrProduct.code} ${codeOrProduct.name || ''}`);
  }
  return /abacus/i.test(String(codeOrProduct || ''));
}

export function isAbacusLearningPathRow(row: {
  productCode?: string;
  subject?: { name?: string; productCode?: string } | string;
}): boolean {
  if (isAbacusProductRef(row.productCode)) return true;
  const sub = row.subject;
  if (typeof sub === 'object' && sub) {
    if (isAbacusProductRef(sub.productCode, sub.name)) return true;
  }
  if (typeof sub === 'string' && isAbacusProductRef(sub)) return true;
  return false;
}

export const LMS_ABACUS_ASSIGNED_PRODUCT = {
  productCode: 'ABACUS',
  productName: 'Abacus',
  structureType: 'level_based' as const,
};

/** Include Abacus in My Programs when licensed (school or per-user toggle). */
export function withLmsAbacusProductAssignments<T extends { productCode?: string; productName?: string }>(
  rows: T[],
  includeAbacus?: boolean,
): Array<T | (Partial<T> & typeof LMS_ABACUS_ASSIGNED_PRODUCT)> {
  if (!includeAbacus) {
    return filterOutAbacusProducts(rows);
  }
  const abacusFromList = rows.find((p) => isAbacusProductRef(p.productCode, p.productName));
  const rest = filterOutAbacusProducts(rows);
  if (abacusFromList) {
    return [abacusFromList, ...rest];
  }
  // TS can't prove a literal is Partial<T> for a generic T; it has none of T's other fields, which Partial allows.
  const synthetic = LMS_ABACUS_ASSIGNED_PRODUCT as Partial<T> & typeof LMS_ABACUS_ASSIGNED_PRODUCT;
  return [synthetic, ...rest];
}

export function filterOutAbacusProducts<T extends { productCode?: string; productName?: string }>(
  products: T[],
): T[] {
  return products.filter((p) => !isAbacusProductRef(p.productCode, p.productName));
}

/** Strip Abacus rows from My Programs browse - those live under the Abacus hub. */
export function filterOutAbacusLearningPathRows<
  T extends { productCode?: string; subject?: { name?: string; productCode?: string } | string },
>(rows: T[]): T[] {
  return rows.filter((row) => !isAbacusLearningPathRow(row));
}

/** Abacus folder browse rows - kept separate from other My Programs products. */
export function abacusPathBrowseRows<
  T extends {
    productCode?: string;
    subject?: { name?: string; productCode?: string } | string;
    pathTopicFolderId?: string | null;
  },
>(rows: T[], pathsOnlyBrowse: boolean): T[] {
  const abacusOnly = rows.filter((row) => isAbacusLearningPathRow(row));
  if (!pathsOnlyBrowse) return abacusOnly;
  return abacusOnly.filter((row) => {
    const folderId = row.pathTopicFolderId;
    return folderId != null && String(folderId).trim() !== '';
  });
}

export function schoolHasAbacusProduct(codes?: Array<string | undefined>): boolean {
  return (codes || []).some((c) => isAbacusProductRef(String(c || '')));
}

export function schoolHasViswamBookProducts(
  codes?: Array<string | undefined>,
  assignments?: { productCode?: string }[],
): boolean {
  if ((codes || []).some((c) => !isAbacusProductRef(String(c || '')))) return true;
  return (assignments || []).some((a) => !isAbacusProductRef(a.productCode));
}

export function filterBookProducts(products: Product[]): Product[] {
  return products.filter((p) => !isAbacusProductRef(p));
}

export function findAbacusProductCode(products: Product[]): string {
  return products.find((p) => isAbacusProductRef(p))?.code || 'ABACUS';
}

export function productAssignmentRowsIncludeAbacus(
  rows: { productCode?: string }[],
  products: Product[] = [],
): boolean {
  return rows.some((row) => {
    const code = String(row.productCode || '').trim();
    if (!code) return false;
    const product = products.find((p) => p.code === code);
    return product ? isAbacusProductRef(product) : isAbacusProductRef(code);
  });
}

export function upsertAbacusAssignmentRow<T extends { productCode?: string }>(
  rows: T[],
  products: Product[],
  newRow: (code: string, product?: Product) => T,
): T[] {
  const code = findAbacusProductCode(products);
  const product = products.find((p) => p.code === code);
  const withoutAbacus = rows.filter((row) => {
    const p = products.find((x) => x.code === row.productCode);
    return p ? !isAbacusProductRef(p) : !isAbacusProductRef(row.productCode || '');
  });
  if (!product) {
    return withoutAbacus.length ? withoutAbacus : [newRow('')];
  }
  return [...withoutAbacus, newRow(code, product)];
}

export function stripAbacusAssignmentRows<T extends { productCode?: string }>(
  rows: T[],
  products: Product[],
): T[] {
  return rows.filter((row) => {
    const p = products.find((x) => x.code === row.productCode);
    return p ? !isAbacusProductRef(p) : !isAbacusProductRef(row.productCode || '');
  });
}

export function defaultNonAbacusProduct(products: Product[]): Product | undefined {
  return (
    products.find((p) => !isAbacusProductRef(p) && !isOpenAccessProduct(p)) ||
    products.find((p) => !isAbacusProductRef(p)) ||
    products[0]
  );
}

/** Seats per Abacus class slot when the super admin leaves "Default max students" empty (shown in that field's label). */
export const ABACUS_DEFAULT_MAX_STRENGTH = 40;

/** Minimal license row when Abacus is toggled on separately from book products. */
export function buildAbacusProductAssignment(
  products: Product[],
  maxStrength = ABACUS_DEFAULT_MAX_STRENGTH,
): {
  productCode: string;
  classesFrom: string;
  classesTo: string;
  maxStrength: number;
  classLicenses: { classNumber: string; maxStrength: number }[];
} {
  const code = findAbacusProductCode(products);
  const product = products.find((p) => p.code === code);
  const levels = getProductClassNumbers(product);
  const slots = levels.length ? levels : ['1', '2', '3'];
  const strength = Math.max(1, maxStrength);
  return {
    productCode: code,
    classesFrom: slots[0],
    classesTo: slots[slots.length - 1],
    maxStrength: strength,
    classLicenses: slots.map((classNumber) => ({
      classNumber,
      maxStrength: strength,
    })),
  };
}
