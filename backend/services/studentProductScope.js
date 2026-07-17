import Product from '../models/Product.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  classLicensedInAssignment,
  expandProductCodesForCatalogLookup,
  getProductAssignmentsForAdmin,
} from './productLicenseService.js';
import {
  dedupeAssignmentsByCatalog,
  matchPlatformProduct,
  resolveCatalogDisplayName,
} from '../utils/productCatalogMatch.js';
import { resolveStudentClassNumber } from '../utils/studentClassContent.js';
import { sortRowsByProductCatalogOrder } from '../utils/productSort.js';

/** Licensed school products visible to a student (class-scoped). */
export async function formatStudentProductScopeForApi(student, studentClassDoc) {
  const { listActiveCatalogProductsBrief } = await import('./productService.js');
  const catalogProducts = await listActiveCatalogProductsBrief();

  const adminId = student?.assignedAdmin?._id || student?.assignedAdmin;
  if (!adminId) return { products: [], catalogProducts };

  const assignments = await getProductAssignmentsForAdmin(adminId);
  const classNum = resolveStudentClassNumber(student, studentClassDoc);
  // Fall back to all school assignments when the student's class can't be resolved
  // (legacy/broken class links) — hiding everything breaks the live app.
  const relevant = classNum
    ? assignments.filter((a) => classLicensedInAssignment(a, classNum))
    : assignments;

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
    };
  });

  return {
    products: sortRowsByProductCatalogOrder(rows, products),
    catalogProducts,
  };
}
