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

/** Ensure Abacus appears in My Programs when the user has LMS Abacus access. */
export function withLmsAbacusAssignedProducts<T extends AbacusAssignedProduct>(
  assigned: T[],
  includeAbacus: boolean,
): T[] {
  if (!includeAbacus) return assigned;
  if (assigned.some((p) => isAbacusProductRef(p.productCode, p.productName))) {
    return assigned;
  }
  return [...assigned, LMS_ABACUS_ASSIGNED_PRODUCT as T];
}
