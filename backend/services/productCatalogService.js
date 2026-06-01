import Product from '../models/Product.js';
import Subject from '../models/Subject.js';
import CatalogClass from '../models/CatalogClass.js';
import { normalizeProductCode, productCodeToLegacyBoard } from '../constants/products.js';
import { extractPlainSubjectNameForContent } from '../utils/resolveSubjectContentIds.js';

function parseGradeFromProductCode(code) {
  const m =
    String(code).match(/[_-]G(\d{1,2})\b/i) ||
    String(code).match(/GRADE[_-]?(\d{1,2})/i) ||
    String(code).match(/\b(\d{1,2})\s*$/);
  return m ? String(parseInt(m[1], 10)) : null;
}

export function isLevelBasedProduct(product) {
  return product?.structureType === 'level_based';
}

function normalizeSubjectsByClassMap(product) {
  const raw = product?.subjectsByClass;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    const cn = String(key).replace(/\D/g, '') || String(key).trim();
    if (!cn) continue;
    out[cn] = (Array.isArray(val) ? val : [])
      .map((s) => String(s).trim())
      .filter(Boolean);
  }
  return out;
}

/** Subject/category names for one class or level slot. */
export function inferCatalogSubjectsForClass(product, classNumber) {
  if (isLevelBasedProduct(product)) {
    if (product?.catalogCategories?.length) {
      return product.catalogCategories.map((s) => String(s).trim()).filter(Boolean);
    }
  } else {
    const cn = String(classNumber || '').replace(/\D/g, '') || String(classNumber || '').trim();
    const byClass = normalizeSubjectsByClassMap(product);
    if (product?.sameSubjectsForAllClasses === false && cn && byClass[cn]?.length) {
      return byClass[cn];
    }
    if (product?.catalogSubjects?.length) {
      return product.catalogSubjects.map((s) => String(s).trim()).filter(Boolean);
    }
  }
  return inferCatalogSubjectsForProduct(product);
}

/** Subject names (class-based) or category names (level-based) — union / default list. */
export function inferCatalogSubjectsForProduct(product) {
  if (isLevelBasedProduct(product)) {
    if (product?.catalogCategories?.length) {
      return product.catalogCategories.map((s) => String(s).trim()).filter(Boolean);
    }
  } else if (product?.sameSubjectsForAllClasses === false) {
    const byClass = normalizeSubjectsByClassMap(product);
    const union = new Set();
    Object.values(byClass).forEach((list) => list.forEach((s) => union.add(s)));
    if (union.size) return [...union];
  } else if (product?.catalogSubjects?.length) {
    return product.catalogSubjects.map((s) => String(s).trim()).filter(Boolean);
  }
  const code = String(product?.code || '');
  const name = String(product?.name || '');
  const hay = `${code} ${name}`.toUpperCase();
  const out = new Set();
  if (/MATH/i.test(hay)) out.add('Mathematics');
  if (/SCIENCE/i.test(hay)) out.add('Science');
  if (/ENGLISH|READER/i.test(hay)) out.add('English');
  if (/SOCIAL/i.test(hay)) out.add('Social Studies');
  if (/ABACUS/i.test(hay)) out.add('Abacus');
  if (/HINDI/i.test(hay)) out.add('Hindi');
  if (out.size === 0) {
    ['Mathematics', 'Science', 'English', 'Social Studies'].forEach((s) => out.add(s));
  }
  return [...out];
}

export function classNumbersForImport(product, options = {}) {
  const { classNumbers, classesFrom, classesTo } = options;
  const fromProduct = (Array.isArray(product?.catalogClassNumbers) ? product.catalogClassNumbers : [])
    .map((n) => String(n).replace(/\D/g, '') || String(n).trim())
    .filter((n) => n && Number(n) >= 1 && Number(n) <= 12);
  if (fromProduct.length) return [...new Set(fromProduct)];

  if (product?.sameSubjectsForAllClasses === false) {
    const fromMap = Object.keys(normalizeSubjectsByClassMap(product))
      .filter((n) => n && Number(n) >= 1 && Number(n) <= 12);
    if (fromMap.length) return [...new Set(fromMap)];
  }

  const explicit = (Array.isArray(classNumbers) ? classNumbers : [])
    .map((n) => String(n).replace(/\D/g, ''))
    .filter((n) => n && Number(n) >= 1 && Number(n) <= 12);
  if (explicit.length) return [...new Set(explicit)];

  const from = parseInt(String(classesFrom), 10);
  const to = parseInt(String(classesTo), 10);
  if (Number.isFinite(from) && Number.isFinite(to)) {
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    const nums = [];
    for (let i = lo; i <= hi; i++) nums.push(String(i));
    return nums;
  }

  const fromCode = parseGradeFromProductCode(product?.code || '');
  if (fromCode) return [fromCode];
  return ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
}

export async function getProductCurriculum(productCode) {
  const code = normalizeProductCode(productCode);
  const [product, classes, subjects] = await Promise.all([
    Product.findOne({ code }).lean(),
    CatalogClass.find({ productCode: code, isActive: { $ne: false } })
      .sort({ classNumber: 1 })
      .lean(),
    Subject.find({ productCode: code, isActive: { $ne: false } })
      .sort({ classNumber: 1, name: 1 })
      .lean(),
  ]);
  if (!product) return null;
  return {
    product,
    classes: classes.map((c) => ({
      _id: String(c._id),
      classNumber: c.classNumber,
      label: c.label || `Class ${c.classNumber}`,
      description: c.description || '',
    })),
    subjects: subjects.map((s) => ({
      _id: String(s._id),
      name: s.name,
      classNumber: s.classNumber,
      productCode: s.productCode,
      board: s.board,
    })),
  };
}

function normalizeClassSlotKey(classNumber) {
  return String(classNumber || '').replace(/\D/g, '') || String(classNumber || '').trim();
}

function subjectPlainNameKey(name) {
  return extractPlainSubjectNameForContent(name).toLowerCase().trim();
}

/** Deactivate catalog rows removed from the product definition; reactivate rows that belong again. */
export async function alignProductCurriculumWithCatalog(product, desiredClassNumbers) {
  const code = normalizeProductCode(product?.code);
  if (!code) return { classesDeactivated: 0, subjectsDeactivated: 0, classesReactivated: 0, subjectsReactivated: 0 };

  const desiredSet = new Set(
    (Array.isArray(desiredClassNumbers) ? desiredClassNumbers : [])
      .map(normalizeClassSlotKey)
      .filter(Boolean),
  );

  let classesDeactivated = 0;
  let classesReactivated = 0;
  let subjectsDeactivated = 0;
  let subjectsReactivated = 0;

  const catalogClasses = await CatalogClass.find({ productCode: code });
  for (const row of catalogClasses) {
    const cn = normalizeClassSlotKey(row.classNumber);
    const shouldBeActive = desiredSet.has(cn);
    if (shouldBeActive && row.isActive === false) {
      row.isActive = true;
      await row.save();
      classesReactivated += 1;
    } else if (!shouldBeActive && row.isActive !== false) {
      row.isActive = false;
      await row.save();
      classesDeactivated += 1;
    }
  }

  const subjects = await Subject.find({
    productCode: code,
    name: { $not: /__deleted__/ },
  });

  for (const sub of subjects) {
    const cn = normalizeClassSlotKey(sub.classNumber);
    let shouldBeActive = desiredSet.has(cn);
    if (shouldBeActive) {
      const allowed = inferCatalogSubjectsForClass(product, cn).map((s) =>
        String(s).toLowerCase().trim(),
      );
      const allowedSet = new Set(allowed);
      shouldBeActive = allowedSet.has(subjectPlainNameKey(sub.name));
    }

    if (shouldBeActive && sub.isActive === false) {
      sub.isActive = true;
      if (!sub.productCode) sub.productCode = code;
      await sub.save();
      subjectsReactivated += 1;
    } else if (!shouldBeActive && sub.isActive !== false) {
      sub.isActive = false;
      await sub.save();
      subjectsDeactivated += 1;
    }
  }

  return {
    classesDeactivated,
    classesReactivated,
    subjectsDeactivated,
    subjectsReactivated,
  };
}

/** Create catalog classes + subjects for a product; align removals from product catalog. */
export async function provisionProductCurriculum(productCode, options = {}) {
  const code = normalizeProductCode(productCode);
  if (!code) throw new Error('Product code is required');

  const product = await Product.findOne({ code, isActive: { $ne: false } });
  if (!product) throw new Error('Product not found');

  const classNums = classNumbersForImport(product, options);
  const alignStats = await alignProductCurriculumWithCatalog(product, classNums);
  const legacyBoard = productCodeToLegacyBoard(code);

  let classesCreated = 0;
  let classesSkipped = 0;
  let subjectsCreated = 0;
  let subjectsSkipped = 0;

  const levelBased = isLevelBasedProduct(product);

  for (const classNumber of classNums) {
    const label = levelBased ? `Level ${classNumber}` : `Class ${classNumber}`;
    const existsClass = await CatalogClass.findOne({ productCode: code, classNumber });
    if (!existsClass) {
      await CatalogClass.create({
        productCode: code,
        classNumber,
        label,
        description: options.classDescription || `Curriculum for ${product.name} — ${label}`,
      });
      classesCreated += 1;
    } else {
      classesSkipped += 1;
      if (!existsClass.isActive) {
        existsClass.isActive = true;
        await existsClass.save();
      }
    }

    const subjectNames = inferCatalogSubjectsForClass(product, classNumber);
    for (const plainName of subjectNames) {
      const storedName = `${plainName}_${classNumber}`;
      const exists = await Subject.findOne({
        name: storedName,
        productCode: code,
        classNumber,
      });
      if (exists) {
        subjectsSkipped += 1;
        let dirty = false;
        if (!exists.productCode) {
          exists.productCode = code;
          dirty = true;
        }
        if (exists.isActive === false) {
          exists.isActive = true;
          dirty = true;
        }
        if (dirty) await exists.save();
        continue;
      }
      await Subject.create({
        name: storedName,
        board: legacyBoard,
        productCode: code,
        classNumber,
        isActive: true,
        createdBy: 'super-admin',
      });
      subjectsCreated += 1;
    }
  }

  return {
    productCode: code,
    productName: product.name,
    classNumbers: classNums,
    classesCreated,
    classesSkipped,
    subjectsCreated,
    subjectsSkipped,
    ...alignStats,
  };
}

/** @deprecated use provisionProductCurriculum */
export async function importSubjectsFromProduct(productCode, options = {}) {
  return provisionProductCurriculum(productCode, options);
}
