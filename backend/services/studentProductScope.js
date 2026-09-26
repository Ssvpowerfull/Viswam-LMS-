import Product from '../models/Product.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  expandProductCodesForCatalogLookup,
} from './productLicenseService.js';
import {
  dedupeAssignmentsByCatalog,
  matchPlatformProduct,
  resolveCatalogDisplayName,
} from '../utils/productCatalogMatch.js';
import { sortRowsByProductCatalogOrder } from '../utils/productSort.js';
import { getStudentProductAssignments } from './studentAssignments.js';

/** Individually assigned products intersected with the school's current license. */
export async function formatStudentProductScopeForApi(student, studentClassDoc) {
  const { listActiveCatalogProductsBrief } = await import('./productService.js');
  const catalogProducts = await listActiveCatalogProductsBrief();

  const adminId = student?.assignedAdmin?._id || student?.assignedAdmin;
  if (!adminId) return { products: [], catalogProducts: [] };

  const relevant = await getStudentProductAssignments(student, studentClassDoc);

  const deduped = dedupeAssignmentsByCatalog(relevant);
  const lookupCodes = expandProductCodesForCatalogLookup(deduped.map((r) => r.productCode));
  const products = lookupCodes.length
    ? await Product.find({
        code: { $in: lookupCodes },
        isActive: { $ne: false },
      })
        .select('code name structureType posterUrl updatedAt sortOrder')
        .lean()
    : [];

  const productMap = new Map(products.map((p) => [normalizeProductCode(p.code), p]));

  const resolveProductForRow = (productCode) => {
    const normalized = normalizeProductCode(productCode);
    const direct = productMap.get(normalized);
    if (direct) return direct;
    const catalog = matchPlatformProduct(normalized);
    if (!catalog) return null;
    const canonical = productMap.get(normalizeProductCode(catalog.canonicalCode));
    if (canonical) return canonical;
    for (const product of products) {
      if (matchPlatformProduct(product.code, product.name)?.key === catalog.key) return product;
    }
    return null;
  };

  const rows = deduped.map((row) => {
    const product = resolveProductForRow(row.productCode);
    return {
      productCode: row.productCode,
      productName: resolveCatalogDisplayName(row.productCode, product?.name || row.productCode),
      structureType: product?.structureType || 'class_based',
      posterUrl: product?.posterUrl || undefined,
      updatedAt: product?.updatedAt ? new Date(product.updatedAt).toISOString() : undefined,
      sortOrder: Number(product?.sortOrder) || 0,
      slots: (row.classLicenses || []).map((slot) => ({
        classNumber: slot.classNumber,
        label: `${product?.structureType === 'level_based' ? 'Level' : 'Class'} ${slot.classNumber}`,
        subjects: slot.subjects || [],
        tag: product?.structureType === 'level_based' ? 'categories' : 'subjects',
      })),
    };
  });

  return {
    products: sortRowsByProductCatalogOrder(rows, products),
    catalogProducts: catalogProducts.filter((p) => rows.some((r) =>
      normalizeProductCode(r.productCode) === normalizeProductCode(p.productCode) ||
      (matchPlatformProduct(r.productCode)?.key && matchPlatformProduct(r.productCode)?.key === matchPlatformProduct(p.productCode)?.key))),
  };
}
