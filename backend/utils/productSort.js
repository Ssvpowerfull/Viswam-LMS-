import { normalizeProductCode } from '../constants/products.js';

/** Same ordering as Super Admin → Paths (`listProducts`: sortOrder asc, name asc). */
export function compareProductCatalogOrder(a, b) {
  const oa = Number(a?.sortOrder) || 0;
  const ob = Number(b?.sortOrder) || 0;
  if (oa !== ob) return oa - ob;
  const na = String(a?.name || a?.productName || a?.code || a?.productCode || '');
  const nb = String(b?.name || b?.productName || b?.code || b?.productCode || '');
  return na.localeCompare(nb, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortProductsByCatalogOrder(products) {
  return [...(products || [])].sort(compareProductCatalogOrder);
}

/** Sort licensed rows (assignments / scope slots) using catalog product metadata. */
export function sortRowsByProductCatalogOrder(rows, catalogProducts) {
  const byCode = new Map(
    (catalogProducts || []).map((p) => [
      normalizeProductCode(p.code || p.productCode),
      p,
    ]),
  );
  return [...(rows || [])].sort((a, b) => {
    const codeA = normalizeProductCode(a.productCode || a.code);
    const codeB = normalizeProductCode(b.productCode || b.code);
    const pa = byCode.get(codeA) || a;
    const pb = byCode.get(codeB) || b;
    return compareProductCatalogOrder(pa, pb);
  });
}
