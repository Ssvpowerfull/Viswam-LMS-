/** True when a product code or name refers to the Abacus program. */
export function isAbacusProductRef(codeOrName?: string, name?: string): boolean {
  if (name !== undefined) {
    return /abacus/i.test(`${codeOrName || ''} ${name || ''}`);
  }
  return /abacus/i.test(String(codeOrName || ''));
}

export type AbacusAssignedProduct = {
  productCode: string;
  productName: string;
  structureType?: string;
  posterUrl?: string;
  posterCacheKey?: string;
};

export const LMS_ABACUS_ASSIGNED_PRODUCT: AbacusAssignedProduct = {
  productCode: 'ABACUS',
  productName: 'Abacus',
  structureType: 'level_based',
};

/** Include Abacus in My Programs when licensed (school or per-user toggle). */
export function withLmsAbacusAssignedProducts<T extends AbacusAssignedProduct>(
  assigned: T[],
  includeAbacus?: boolean,
): T[] {
  if (!includeAbacus) {
    return filterOutAbacusProducts(assigned);
  }
  const abacusFromList = assigned.find((p) =>
    isAbacusProductRef(p.productCode, p.productName),
  );
  const rest = filterOutAbacusProducts(assigned);
  if (abacusFromList) {
    return [abacusFromList, ...rest];
  }
  return [LMS_ABACUS_ASSIGNED_PRODUCT as T, ...rest];
}

/** Keep Viswam curriculum products separate from Abacus (Abacus has its own hub). */
export function filterOutAbacusProducts<T extends { productCode?: string; productName?: string; code?: string; name?: string }>(
  products: T[],
): T[] {
  return products.filter(
    (p) => !isAbacusProductRef(p.productCode || p.code, p.productName || p.name),
  );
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

/** Strip Abacus rows from My Programs — those live under the Abacus hub. */
export function filterOutAbacusLearningPathRows<T extends { productCode?: string; subject?: { name?: string; productCode?: string } | string }>(
  rows: T[],
): T[] {
  return rows.filter((row) => !isAbacusLearningPathRow(row));
}

/** Abacus folder browse rows — kept separate from other My Programs products. */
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

/** Remove Abacus from dashboard rails — Abacus opens via the center portal button only. */
export function stripAbacusDashboardTiles<T extends { key?: string; productCode?: string; name?: string }>(
  rows: T[],
): T[] {
  return rows.filter((row) => !isAbacusProductRef(row.productCode || row.key || '', row.name));
}
