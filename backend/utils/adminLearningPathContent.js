import mongoose from 'mongoose';
import Content from '../models/Content.js';
import ProductPeriod from '../models/ProductPeriod.js';
import User from '../models/User.js';
import {
  getProductAssignmentsForAdmin,
  resolveProductCodeForClassNumber,
} from '../services/productLicenseService.js';
import {
  filterCatalogSubjectIdsByNames,
  findCatalogSubjectIdsForClass,
  isClassLicensedByAssignments,
  licensedSubjectsForClass,
  resolveLicensedClassSubjectIds,
} from './licensedCatalogSubjects.js';
import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
  filterToActiveCatalogSubjectIds,
} from './activeCatalog.js';
import { resolveSubjectContentIdsMany } from './resolveSubjectContentIds.js';
import { resolveStudentContentBoard } from './studentLibraryContents.js';
import {
  normalizeClassNumberLabel,
  filterContentsForStudentClass,
} from './studentClassContent.js';
import { filterLearningContentsStrict } from './studentOttAccess.js';

const ADMIN_LEARNING_PATH_CACHE_TTL_MS = 45_000;
const adminLearningPathCache = new Map();

function adminLearningPathCacheKey(adminId, options = {}) {
  const { subjectIdFilter = null, idsOnly = false, skipClassSync = false } = options;
  return `${adminId}::${subjectIdFilter || ''}::${idsOnly ? '1' : '0'}::${skipClassSync ? '1' : '0'}`;
}

export function invalidateAdminLearningPathContentCache(adminId) {
  if (!adminId) {
    adminLearningPathCache.clear();
    return;
  }
  const prefix = `${String(adminId)}::`;
  for (const key of adminLearningPathCache.keys()) {
    if (key.startsWith(prefix)) adminLearningPathCache.delete(key);
  }
}

/** Require an explicit product code on content when the school class has a licensed product. */
function productCodeMatchesRow(productCode, row) {
  if (!productCode) return true;
  const code = normalizeProductCode(productCode);
  if (!code) return true;
  const rowCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  if (!rowCode) return true;
  const rowName =
    typeof row.subject === 'object' ? row.subject?.name || row.subject?.code : '';
  return productCodesMatchCatalog(code, rowCode, rowName);
}

async function loadPeriodContentIdsByProduct(assignments = []) {
  const codes = [
    ...new Set(assignments.map((row) => normalizeProductCode(row.productCode)).filter(Boolean)),
  ];
  if (!codes.length) return new Map();

  const periods = await ProductPeriod.find({
    productCode: { $in: codes },
    isActive: { $ne: false },
  })
    .select('productCode items subtopics')
    .lean();

  const byProduct = new Map();
  for (const period of periods) {
    const code = normalizeProductCode(period.productCode);
    if (!code) continue;
    if (!byProduct.has(code)) byProduct.set(code, new Set());
    const bucket = byProduct.get(code);
    for (const item of period.items || []) {
      const id = item?.contentId ? String(item.contentId) : '';
      if (id) bucket.add(id);
    }
    for (const st of period.subtopics || []) {
      for (const item of st.items || []) {
        const id = item?.contentId ? String(item.contentId) : '';
        if (id) bucket.add(id);
      }
    }
  }
  return byProduct;
}

function rowMatchesSubjectFilter(row, subjectIdFilter) {
  if (!subjectIdFilter) return true;
  const want = String(subjectIdFilter);
  const sid = String(row.subject?._id || row.subject || '');
  return sid === want;
}

/**
 * Learning-path content for a school admin (textbooks + learning_path + ott).
 * Batched DB reads for faster response.
 */
export async function loadAdminAssignedLearningPathContents(adminId, options = {}) {
  const { subjectIdFilter = null, idsOnly = false, skipClassSync = false } = options;

  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
    return [];
  }

  const cacheKey = adminLearningPathCacheKey(adminId, options);
  const cached = adminLearningPathCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ADMIN_LEARNING_PATH_CACHE_TTL_MS) {
    return cached.data;
  }

  const loadResult = await loadAdminAssignedLearningPathContentsUncached(adminId, {
    subjectIdFilter,
    idsOnly,
    skipClassSync,
  });
  adminLearningPathCache.set(cacheKey, { at: Date.now(), data: loadResult });
  return loadResult;
}

async function loadAdminAssignedLearningPathContentsUncached(adminId, options = {}) {
  const { subjectIdFilter = null, idsOnly = false, skipClassSync = false } = options;

  const admin = await User.findById(adminId)
    .select('board curriculumBoard isAsliPrepExclusive')
    .lean();
  if (!admin) return [];

  const Class = (await import('../models/Class.js')).default;
  const assignments = await getProductAssignmentsForAdmin(adminId);
  const boardUpper = resolveStudentContentBoard(admin, admin.board);

  let adminClasses = await Class.find({
    assignedAdmin: adminId,
    isActive: { $ne: false },
  })
    .select('_id classNumber assignedSubjects productCode')
    .populate('assignedSubjects', '_id name isActive')
    .lean();

  const contexts = [];
  const seenContextKeys = new Set();

  if (!adminClasses.length && assignments.length > 0) {
    if (skipClassSync) {
      const boardUpperFast = resolveStudentContentBoard(admin, admin.board);
      for (const assignment of assignments) {
        const productCode = normalizeProductCode(assignment.productCode);
        const slots = assignment.classLicenses?.length ? assignment.classLicenses : [];
        for (const slot of slots) {
          const classNum = normalizeClassNumberLabel(slot.classNumber);
          if (!classNum) continue;
          const key = `${productCode || 'none'}::${classNum}`;
          if (seenContextKeys.has(key)) continue;
          if (!isClassLicensedByAssignments(classNum, assignments)) continue;

          let librarySubjectIds = await findCatalogSubjectIdsForClass(productCode, classNum);
          librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);
          const licensedSubjectNames = licensedSubjectsForClass(assignments, productCode, classNum);
          if (licensedSubjectNames?.length) {
            librarySubjectIds = await filterCatalogSubjectIdsByNames(
              librarySubjectIds,
              licensedSubjectNames,
            );
          }
          if (!librarySubjectIds.length) continue;

          const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
            board: boardUpperFast,
          });
          const queryIds = contentSubjectIds.length ? contentSubjectIds : librarySubjectIds;
          if (subjectIdFilter) {
            const filterOid = String(subjectIdFilter);
            const inScope =
              queryIds.some((id) => String(id) === filterOid) ||
              librarySubjectIds.some((id) => String(id) === filterOid);
            if (!inScope) continue;
          }
          seenContextKeys.add(key);
          contexts.push({
            classNum,
            productCode,
            librarySubjectIds,
            queryIds,
            activeIdSet: buildActiveSubjectIdSet(queryIds),
          });
        }
      }
    } else {
      const { syncLicensedCatalogSubjectsToAdminClasses } = await import(
        './licensedCatalogSubjects.js'
      );
      await syncLicensedCatalogSubjectsToAdminClasses(adminId, assignments);
      adminClasses = await Class.find({
        assignedAdmin: adminId,
        isActive: { $ne: false },
      })
        .select('_id classNumber assignedSubjects productCode')
        .populate('assignedSubjects', '_id name isActive')
        .lean();
    }
  }

  const pushContext = async (classDoc, classNum, productCode) => {
    const code = normalizeProductCode(productCode);
    const key = `${code || 'none'}::${classNum}`;
    if (seenContextKeys.has(key)) return;
    seenContextKeys.add(key);

    if (assignments.length > 0 && !code) return;
    if (!isClassLicensedByAssignments(classNum, assignments)) return;

    let librarySubjectIds = await resolveLicensedClassSubjectIds(classDoc, assignments);
    librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

    const licensedSubjectNames = licensedSubjectsForClass(assignments, code, classNum);
    if (licensedSubjectNames?.length) {
      librarySubjectIds = await filterCatalogSubjectIdsByNames(
        librarySubjectIds,
        licensedSubjectNames,
      );
    }
    if (librarySubjectIds.length === 0) return;

    const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
      board: boardUpper,
    });
    const queryIds = contentSubjectIds.length ? contentSubjectIds : librarySubjectIds;
    const activeIdSet = buildActiveSubjectIdSet(queryIds);

    if (subjectIdFilter) {
      const filterOid = String(subjectIdFilter);
      const inScope =
        queryIds.some((id) => String(id) === filterOid) ||
        librarySubjectIds.some((id) => String(id) === filterOid);
      if (!inScope) return;
    }

    contexts.push({
      classNum,
      productCode: code,
      librarySubjectIds,
      queryIds,
      activeIdSet,
    });
  };

  if (!contexts.length) {
    if (assignments.length) {
      for (const assignment of assignments) {
        const productCode = normalizeProductCode(assignment.productCode);
        const slots = assignment.classLicenses?.length ? assignment.classLicenses : null;
        if (slots?.length) {
          for (const slot of slots) {
            const classNum = normalizeClassNumberLabel(slot.classNumber);
            if (!classNum) continue;
            const classDoc = adminClasses.find(
              (c) => normalizeClassNumberLabel(c.classNumber) === classNum,
            );
            if (!classDoc) continue;
            await pushContext(classDoc, classNum, productCode);
          }
        } else {
          for (const classDoc of adminClasses) {
            const classNum = normalizeClassNumberLabel(classDoc.classNumber);
            if (!classNum) continue;
            if (!isClassLicensedByAssignments(classNum, [assignment])) continue;
            await pushContext(classDoc, classNum, productCode);
          }
        }
      }
    } else {
      for (const classDoc of adminClasses) {
        const classNum = normalizeClassNumberLabel(classDoc.classNumber);
        if (!classNum) continue;
        if (!isClassLicensedByAssignments(classNum, assignments)) continue;
        const productCode =
          classDoc.productCode || resolveProductCodeForClassNumber(classNum, assignments);
        await pushContext(classDoc, classNum, productCode);
      }
    }
  }

  if (!contexts.length) return [];

  const periodContentByProduct = assignments.length
    ? await loadPeriodContentIdsByProduct(assignments)
    : new Map();

  const allQueryIdStrs = new Set();
  for (const ctx of contexts) {
    for (const id of ctx.queryIds) allQueryIdStrs.add(String(id));
  }

  const allQueryOids = [...allQueryIdStrs]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (!allQueryOids.length) return [];

  const baseQuery = {
    subject: { $in: allQueryOids },
    isActive: true,
    $or: [
      { contentChannel: 'learning_path' },
      { contentChannel: 'curriculum' },
      { contentChannel: 'ott' },
      { contentChannel: { $exists: false } },
      { contentChannel: null },
    ],
  };

  let contentQuery = Content.find(baseQuery).populate(
    'subject',
    'name isActive classNumber productCode board',
  );
  if (idsOnly) {
    contentQuery = contentQuery.select(
      '_id subject contentChannel classNumber productCode createdAt',
    );
  }
  let allRows = await contentQuery.sort({ catalogOrder: 1, createdAt: 1 }).limit(800).lean();

  const seen = new Set();
  const merged = [];

  for (const ctx of contexts) {
    const queryIdSet = new Set(ctx.queryIds.map((id) => String(id)));
    let rows = allRows.filter((r) => {
      const sid = String(r.subject?._id || r.subject || '');
      return queryIdSet.has(sid);
    });

    rows = filterContentRowsForActiveCatalog(rows, ctx.activeIdSet);
    rows = filterContentsForStudentClass(rows, ctx.classNum, ctx.librarySubjectIds);
    rows = filterLearningContentsStrict(rows, ctx.classNum, ctx.librarySubjectIds);
    rows = rows.filter((r) => productCodeMatchesRow(ctx.productCode, r));

    const productKey = normalizeProductCode(ctx.productCode);
    const periodIds = productKey ? periodContentByProduct.get(productKey) : null;
    if (periodIds?.size) {
      rows = rows.filter((r) => {
        // OTT + curriculum studio uploads are visible by class/subject — not period-gated.
        const ch = String(r.contentChannel || 'curriculum').toLowerCase();
        if (ch === 'ott' || ch === 'curriculum') return true;
        return periodIds.has(String(r._id));
      });
    }

    for (const row of rows) {
      if (!rowMatchesSubjectFilter(row, subjectIdFilter)) continue;
      const key = String(row._id);
      if (seen.has(key)) continue;
      seen.add(key);
      if (idsOnly) {
        merged.push({
          _id: row._id,
          classNumber: row.classNumber || ctx.classNum,
          productCode:
            productKey || normalizeProductCode(row.productCode || row.subject?.productCode) || '',
          subject: row.subject,
          contentChannel: row.contentChannel,
        });
      } else {
        merged.push({
          ...row,
          classNumber: row.classNumber || ctx.classNum,
          productCode:
            productKey || normalizeProductCode(row.productCode || row.subject?.productCode) || '',
        });
      }
    }
  }

  if (!idsOnly) {
    const { compareContentCatalogOrder } = await import('./catalogOrder.js');
    merged.sort(compareContentCatalogOrder);
  }

  return merged;
}

/** Content IDs licensed for this school admin (lightweight — for period list filtering). */
export async function loadAdminAllowedLearningPathContentIds(adminId) {
  const rows = await loadAdminAssignedLearningPathContents(adminId, {
    idsOnly: true,
    skipClassSync: true,
  });
  return new Set(rows.map((row) => String(row._id)));
}
