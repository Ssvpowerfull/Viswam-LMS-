import Product from '../models/Product.js';
import User from '../models/User.js';
import School from '../models/School.js';
import SchoolProductScope from '../models/SchoolProductScope.js';
import {
  DEFAULT_PRODUCTS,
  normalizeProductCode,
  legacyBoardToProductCode,
  productCodeToLegacyBoard,
} from '../constants/products.js';
import {
  CATALOG_KEY_TO_PRODUCT_GROUP,
  isOpenAccessProduct,
  isOpenAccessProductGroup,
  normalizeProductGroup,
} from '../constants/productGroups.js';
import { matchPlatformProduct } from '../utils/productCatalogMatch.js';
import {
  saveProductClassLicenses,
  assignProductsToAdmin,
  buildWorkspaceWithCapacity,
  buildWorkspaceProgramsSummary,
  assertCanEnrollStudentInClass,
  getClassCapacityStatus,
} from './productLicenseService.js';

function resolveProductGroup(code, name, explicit) {
  const fromPayload = normalizeProductGroup(explicit);
  if (fromPayload) return fromPayload;
  const hit = matchPlatformProduct(code, name);
  if (hit?.key && CATALOG_KEY_TO_PRODUCT_GROUP[hit.key]) {
    return CATALOG_KEY_TO_PRODUCT_GROUP[hit.key];
  }
  return '';
}

export {
  assertCanEnrollStudentInClass,
  getClassCapacityStatus,
  saveProductClassLicenses,
  assignProductsToAdmin,
  buildWorkspaceWithCapacity,
};

function normalizeStringList(arr) {
  return Array.isArray(arr)
    ? arr.map((s) => String(s).trim()).filter(Boolean)
    : [];
}

function normalizeClassNumbers(arr) {
  return [...new Set(normalizeStringList(arr).map((n) => String(n).replace(/\D/g, '') || String(n).trim()))].filter(
    Boolean,
  );
}

function normalizeSubjectsByClass(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    const cn = String(key).replace(/\D/g, '') || String(key).trim();
    if (!cn) continue;
    out[cn] = normalizeStringList(val);
  }
  return out;
}

function resolveOpenAccess(payload, existing) {
  // Vocational Courses + Edutalks never need classes/levels/subjects or school assignment.
  if (payload?.openAccess === true || existing?.openAccess === true) return true;
  return isOpenAccessProductGroup(payload?.productGroup || existing?.productGroup);
}

function assertClassBasedHasClasses(structureType, classNumbers, { openAccess = false } = {}) {
  if (openAccess || structureType === 'level_based') return;
  const classes = normalizeClassNumbers(classNumbers);
  if (!classes.length) {
    throw new Error('At least one class is required for class-based products');
  }
}

function assertLevelBasedHasLevels(structureType, classNumbers, { openAccess = false } = {}) {
  if (openAccess || structureType !== 'level_based') return;
  const levels = normalizeClassNumbers(classNumbers);
  if (!levels.length) {
    throw new Error('At least one level is required for level-based products');
  }
}

export async function seedProductsIfEmpty() {
  const count = await Product.countDocuments();
  if (count > 0) return;
  await Product.insertMany(DEFAULT_PRODUCTS);
  console.log(`✅ Seeded ${DEFAULT_PRODUCTS.length} products (books)`);
}

export async function listProducts({ activeOnly = true } = {}) {
  const q = activeOnly ? { isActive: true } : {};
  const rows = await Product.find(q).sort({ sortOrder: 1, name: 1 }).lean();
  return rows.map((p) => {
    const productGroup = resolveProductGroup(p.code, p.name, p.productGroup);
    return {
      ...p,
      productGroup,
      openAccess: isOpenAccessProduct({ ...p, productGroup }),
    };
  });
}

/** Active catalog rows for dashboard “21st Century Skills” (excludes deleted/inactive). */
export async function listActiveCatalogProductsBrief() {
  const products = await Product.find({ isActive: { $ne: false } })
    .select('code name structureType productGroup posterUrl updatedAt sortOrder openAccess')
    .sort({ sortOrder: 1, name: 1 })
    .lean();
  return products.map((p) => {
    const productGroup = resolveProductGroup(p.code, p.name, p.productGroup);
    const openAccess = isOpenAccessProduct({ ...p, productGroup });
    return {
      productCode: p.code,
      productName: p.name || p.code,
      structureType: p.structureType || 'class_based',
      productGroup,
      openAccess,
      posterUrl: p.posterUrl ? String(p.posterUrl).trim() : undefined,
      updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : undefined,
      sortOrder: Number(p.sortOrder) || 0,
    };
  });
}

export async function getProductByCode(code) {
  return Product.findOne({ code: normalizeProductCode(code), isActive: true }).lean();
}

export async function createProduct(payload) {
  const code = normalizeProductCode(payload.code);
  if (!code) throw new Error('Product code is required');
  const existing = await Product.findOne({ code });
  if (existing) throw new Error('Product code already exists');
  const name = payload.name || code;
  const productGroup = resolveProductGroup(code, name, payload.productGroup);
  const openAccess = resolveOpenAccess(payload, { productGroup });
  const structureType =
    payload.structureType === 'level_based' ? 'level_based' : 'class_based';
  const catalogClassNumbers = openAccess
    ? []
    : normalizeClassNumbers(payload.catalogClassNumbers);
  if (!openAccess) {
    assertClassBasedHasClasses(structureType, catalogClassNumbers, { openAccess: false });
    assertLevelBasedHasLevels(structureType, catalogClassNumbers, { openAccess: false });
  }
  const doc = await Product.create({
    code,
    name,
    description: payload.description || '',
    productGroup,
    openAccess,
    posterUrl: String(payload.posterUrl || '').trim(),
    isPremium: !!payload.isPremium,
    allowedContentTypes: payload.allowedContentTypes || DEFAULT_PRODUCTS[0].allowedContentTypes,
    structureType,
    catalogClassNumbers,
    sameSubjectsForAllClasses: openAccess ? true : payload.sameSubjectsForAllClasses !== false,
    catalogSubjects: openAccess ? [] : normalizeStringList(payload.catalogSubjects),
    subjectsByClass: openAccess ? {} : normalizeSubjectsByClass(payload.subjectsByClass),
    catalogCategories: openAccess ? [] : normalizeStringList(payload.catalogCategories),
    isActive: payload.isActive !== false,
    sortOrder: Number(payload.sortOrder) || 0,
  });
  if (!openAccess) {
    const { provisionProductCurriculum } = await import('./productCatalogService.js');
    await provisionProductCurriculum(code, {});
  }
  return doc.toObject();
}

function stripProductFromAssignments(assignments, productCode) {
  if (!Array.isArray(assignments) || !assignments.length) return assignments || [];
  return assignments.filter(
    (row) => normalizeProductCode(row?.productCode) !== productCode,
  );
}

function nextPrimaryProductCode(codes, currentPrimary, removedCode) {
  const remaining = (Array.isArray(codes) ? codes : [])
    .map((c) => normalizeProductCode(c))
    .filter((c) => c && c !== removedCode);
  const primary = normalizeProductCode(currentPrimary);
  if (primary && primary !== removedCode && remaining.includes(primary)) {
    return primary;
  }
  return remaining[0] || '';
}

/** Detach school/admin licenses, then permanently remove the catalog product. */
export async function deleteProduct(code) {
  const normalized = normalizeProductCode(code);
  if (!normalized) throw new Error('Product code is required');

  const doc = await Product.findOne({ code: normalized });
  if (!doc) throw new Error('Product not found');

  await SchoolProductScope.deleteMany({ productCode: normalized });

  const [schools, admins] = await Promise.all([
    School.find({
      $or: [
        { productCodes: normalized },
        { primaryProductCode: normalized },
        { 'productAssignments.productCode': normalized },
      ],
    }),
    User.find({
      role: 'admin',
      $or: [
        { productCodes: normalized },
        { primaryProductCode: normalized },
        { 'productAssignments.productCode': normalized },
      ],
    }),
  ]);

  for (const school of schools) {
    school.productCodes = (school.productCodes || [])
      .map((c) => normalizeProductCode(c))
      .filter((c) => c && c !== normalized);
    school.productAssignments = stripProductFromAssignments(
      school.productAssignments,
      normalized,
    );
    school.primaryProductCode = nextPrimaryProductCode(
      school.productCodes,
      school.primaryProductCode,
      normalized,
    );
    await school.save();
  }

  for (const admin of admins) {
    admin.productCodes = (admin.productCodes || [])
      .map((c) => normalizeProductCode(c))
      .filter((c) => c && c !== normalized);
    admin.productAssignments = stripProductFromAssignments(
      admin.productAssignments,
      normalized,
    );
    admin.primaryProductCode = nextPrimaryProductCode(
      admin.productCodes,
      admin.primaryProductCode,
      normalized,
    );
    await admin.save();
  }

  await Product.deleteOne({ _id: doc._id });
  return {
    code: normalized,
    name: doc.name,
    detachedSchools: schools.length,
    detachedAdmins: admins.length,
  };
}

export async function updateProduct(code, payload) {
  const doc = await Product.findOne({ code: normalizeProductCode(code) });
  if (!doc) throw new Error('Product not found');
  if (payload.name !== undefined) doc.name = payload.name;
  if (payload.description !== undefined) doc.description = payload.description;
  if (payload.productGroup !== undefined) {
    doc.productGroup = resolveProductGroup(doc.code, payload.name ?? doc.name, payload.productGroup);
  } else if (!doc.productGroup) {
    doc.productGroup = resolveProductGroup(doc.code, doc.name, '');
  }
  if (payload.openAccess !== undefined) {
    doc.openAccess = !!payload.openAccess;
  } else if (isOpenAccessProductGroup(doc.productGroup)) {
    doc.openAccess = true;
  }
  if (payload.posterUrl !== undefined) doc.posterUrl = String(payload.posterUrl || '').trim();
  if (payload.isPremium !== undefined) doc.isPremium = !!payload.isPremium;
  if (payload.allowedContentTypes !== undefined) {
    doc.allowedContentTypes = payload.allowedContentTypes;
  }
  if (payload.isActive !== undefined) doc.isActive = !!payload.isActive;
  if (payload.sortOrder !== undefined) doc.sortOrder = Number(payload.sortOrder);
  if (payload.structureType !== undefined) {
    doc.structureType =
      payload.structureType === 'level_based' ? 'level_based' : 'class_based';
  }
  if (payload.catalogClassNumbers !== undefined) {
    doc.catalogClassNumbers = normalizeClassNumbers(payload.catalogClassNumbers);
  }
  if (payload.sameSubjectsForAllClasses !== undefined) {
    doc.sameSubjectsForAllClasses = !!payload.sameSubjectsForAllClasses;
  }
  if (payload.catalogSubjects !== undefined) {
    doc.catalogSubjects = normalizeStringList(payload.catalogSubjects);
  }
  if (payload.subjectsByClass !== undefined) {
    doc.subjectsByClass = normalizeSubjectsByClass(payload.subjectsByClass);
  }
  if (payload.catalogCategories !== undefined) {
    doc.catalogCategories = normalizeStringList(payload.catalogCategories);
  }
  if (payload.periodUseSubtopics !== undefined) {
    doc.periodUseSubtopics = !!payload.periodUseSubtopics;
  }
  const catalogFields = [
    'catalogClassNumbers',
    'sameSubjectsForAllClasses',
    'catalogSubjects',
    'subjectsByClass',
    'catalogCategories',
    'structureType',
  ];
  const catalogTouched = catalogFields.some((f) => payload[f] !== undefined);
  const openAccess = resolveOpenAccess(payload, doc);
  if (openAccess) {
    doc.openAccess = true;
    doc.catalogClassNumbers = [];
    doc.catalogSubjects = [];
    doc.subjectsByClass = {};
    doc.catalogCategories = [];
  } else if (catalogTouched || payload.openAccess === false) {
    // Only a change to the class/level setup must leave classes or levels in place; a cover,
    // name or price edit on a product saved without classes must still go through.
    const effectiveStructure =
      doc.structureType === 'level_based' ? 'level_based' : 'class_based';
    assertClassBasedHasClasses(effectiveStructure, doc.catalogClassNumbers, { openAccess: false });
    assertLevelBasedHasLevels(effectiveStructure, doc.catalogClassNumbers, { openAccess: false });
  }
  await doc.save();

  // Curriculum sync updates catalog classes/subjects only — never school product licenses.
  let curriculumSync = null;
  if (catalogTouched && !openAccess) {
    const { provisionProductCurriculum } = await import('./productCatalogService.js');
    curriculumSync = await provisionProductCurriculum(doc.code, {});
  }

  const out = doc.toObject();
  if (curriculumSync) out.curriculumSync = curriculumSync;
  return out;
}

export async function applyProductsToSchoolAdmin(admin, school, { primaryProduct, productCodes }) {
  const codes = (Array.isArray(productCodes) ? productCodes : [primaryProduct])
    .map(normalizeProductCode)
    .filter(Boolean);
  const primary = normalizeProductCode(primaryProduct || codes[0] || '');
  if (!codes.length) throw new Error('At least one product is required for the school');
  if (!codes.includes(primary)) codes.unshift(primary);

  const product = await getProductByCode(primary);
  if (!product) throw new Error(`Unknown product: ${primary}`);

  const legacyBoard = productCodeToLegacyBoard(primary);

  if (school) {
    school.board = legacyBoard;
    school.primaryProductCode = primary;
    school.productCodes = codes;
    school.isAsliPrepExclusive = !!product.isPremium;
  }

  if (admin) {
    admin.board = legacyBoard;
    admin.primaryProductCode = primary;
    admin.productCodes = codes;
    admin.isAsliPrepExclusive = !!product.isPremium;
  }

  return { primary, codes, product };
}

export async function getAdminProductWorkspace(adminId, options = {}) {
  if (options.lite) {
    return buildWorkspaceProgramsSummary(adminId);
  }
  return buildWorkspaceWithCapacity(adminId);
}

export async function upsertProductClassLicenses(adminId, productCode, classLicenses) {
  return saveProductClassLicenses(adminId, productCode, classLicenses);
}
