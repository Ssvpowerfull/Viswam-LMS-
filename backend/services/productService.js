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
  saveProductClassLicenses,
  assignProductsToAdmin,
  buildWorkspaceWithCapacity,
  buildWorkspaceProgramsSummary,
  assertCanEnrollStudentInClass,
  getClassCapacityStatus,
} from './productLicenseService.js';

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

function assertClassBasedHasClasses(structureType, classNumbers) {
  if (structureType === 'level_based') return;
  const classes = normalizeClassNumbers(classNumbers);
  if (!classes.length) {
    throw new Error('At least one class is required for class-based products');
  }
}

function assertLevelBasedHasLevels(structureType, classNumbers) {
  if (structureType !== 'level_based') return;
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
  return Product.find(q).sort({ sortOrder: 1, name: 1 }).lean();
}

export async function getProductByCode(code) {
  return Product.findOne({ code: normalizeProductCode(code), isActive: true }).lean();
}

export async function createProduct(payload) {
  const code = normalizeProductCode(payload.code);
  if (!code) throw new Error('Product code is required');
  const existing = await Product.findOne({ code });
  if (existing) throw new Error('Product code already exists');
  const structureType =
    payload.structureType === 'level_based' ? 'level_based' : 'class_based';
  const catalogClassNumbers = normalizeClassNumbers(payload.catalogClassNumbers);
  assertClassBasedHasClasses(structureType, catalogClassNumbers);
  assertLevelBasedHasLevels(structureType, catalogClassNumbers);
  const doc = await Product.create({
    code,
    name: payload.name || code,
    description: payload.description || '',
    posterUrl: String(payload.posterUrl || '').trim(),
    isPremium: !!payload.isPremium,
    allowedContentTypes: payload.allowedContentTypes || DEFAULT_PRODUCTS[0].allowedContentTypes,
    structureType,
    catalogClassNumbers,
    sameSubjectsForAllClasses: payload.sameSubjectsForAllClasses !== false,
    catalogSubjects: normalizeStringList(payload.catalogSubjects),
    subjectsByClass: normalizeSubjectsByClass(payload.subjectsByClass),
    catalogCategories: normalizeStringList(payload.catalogCategories),
    isActive: payload.isActive !== false,
    sortOrder: Number(payload.sortOrder) || 0,
  });
  const { provisionProductCurriculum } = await import('./productCatalogService.js');
  await provisionProductCurriculum(code, {});
  return doc.toObject();
}

export async function deleteProduct(code) {
  const normalized = normalizeProductCode(code);
  if (!normalized) throw new Error('Product code is required');

  const doc = await Product.findOne({ code: normalized });
  if (!doc) throw new Error('Product not found');

  const [schoolsUsing, adminsUsing, scopesUsing] = await Promise.all([
    School.countDocuments({
      $or: [{ productCodes: normalized }, { primaryProductCode: normalized }],
    }),
    User.countDocuments({
      role: 'admin',
      $or: [{ productCodes: normalized }, { primaryProductCode: normalized }],
    }),
    SchoolProductScope.countDocuments({ productCode: normalized }),
  ]);

  const inUse = schoolsUsing + adminsUsing + scopesUsing;
  if (inUse > 0) {
    throw new Error(
      `Cannot delete: product is assigned to ${schoolsUsing + adminsUsing} school(s) and has ${scopesUsing} class license record(s). Remove it from schools first.`,
    );
  }

  await Product.deleteOne({ _id: doc._id });
  return { code: normalized, name: doc.name };
}

export async function updateProduct(code, payload) {
  const doc = await Product.findOne({ code: normalizeProductCode(code) });
  if (!doc) throw new Error('Product not found');
  if (payload.name !== undefined) doc.name = payload.name;
  if (payload.description !== undefined) doc.description = payload.description;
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
  const effectiveStructure =
    doc.structureType === 'level_based' ? 'level_based' : 'class_based';
  assertClassBasedHasClasses(effectiveStructure, doc.catalogClassNumbers);
  assertLevelBasedHasLevels(effectiveStructure, doc.catalogClassNumbers);
  await doc.save();

  // Curriculum sync updates catalog classes/subjects only — never school product licenses.
  const catalogFields = [
    'catalogClassNumbers',
    'sameSubjectsForAllClasses',
    'catalogSubjects',
    'subjectsByClass',
    'catalogCategories',
    'structureType',
  ];
  const catalogTouched = catalogFields.some((f) => payload[f] !== undefined);
  let curriculumSync = null;
  if (catalogTouched) {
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
