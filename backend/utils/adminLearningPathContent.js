import mongoose from 'mongoose';
import Content from '../models/Content.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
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
  classLabelFromContent,
} from './studentClassContent.js';
import { filterLearningContentsStrict } from './studentOttAccess.js';
import { rowMatchesLicensedAssignments } from './licensedPathScope.js';

function hasPathTopicFolder(row) {
  const id = row?.pathTopicFolderId;
  return id != null && String(id).trim() !== '';
}

function pathFolderRowMatchesContext(row, ctx) {
  if (!hasPathTopicFolder(row)) return false;
  return productCodeMatchesRow(ctx.productCode, row);
}

function pushPathBrowseContext(contexts, seenContextKeys, payload) {
  const code = normalizeProductCode(payload.productCode);
  const classNum = normalizeClassNumberLabel(payload.classNum);
  const key = `${code || 'none'}::${classNum || '__product__'}`;
  if (seenContextKeys.has(key)) return;
  seenContextKeys.add(key);
  contexts.push({
    classNum: classNum || '',
    productCode: code,
    librarySubjectIds: payload.librarySubjectIds || [],
    queryIds: payload.queryIds || [],
    activeIdSet: payload.activeIdSet || new Set(),
  });
}

function serializePathTopicFolderId(value) {
  if (value == null || value === '') return undefined;
  if (typeof value === 'object' && value !== null && '_id' in value) {
    const id = String(value._id || '').trim();
    return id || undefined;
  }
  const id = String(value).trim();
  return id || undefined;
}

/** Browse-path projection — drop description/storage and other unused fields (publishSchedule is kept: students must not see scheduled OTT early). */
const LEARNING_PATH_BROWSE_SELECT = [
  '_id',
  'title',
  'type',
  'contentType',
  'fileUrl',
  'fileUrls',
  'youtubeUrl',
  'downloadUrl',
  'streamVideoId',
  'thumbnailUrl',
  'size',
  'duration',
  'classNumber',
  'productCode',
  'contentChannel',
  'catalogOrder',
  'createdAt',
  'chapter',
  'module',
  'topic',
  'pathTopicFolderId',
  'abacusCategory',
  'abacusLevel',
  'subject',
  'isActive',
  'board',
  'publishSchedule',
].join(' ');

const LEARNING_PATH_IDS_ONLY_SELECT =
  '_id subject contentChannel classNumber productCode pathTopicFolderId createdAt catalogOrder';

async function loadLicensedPathFolderContentRows(assignments, idsOnly) {
  const codes = [
    ...new Set(assignments.map((row) => normalizeProductCode(row.productCode)).filter(Boolean)),
  ];
  if (!codes.length) return [];

  const { expandProductCodesForCatalogLookup } = await import('../services/productLicenseService.js');
  const lookupCodes = new Set();
  for (const code of codes) {
    for (const expanded of expandProductCodesForCatalogLookup([code])) {
      const normalized = normalizeProductCode(expanded);
      if (normalized) lookupCodes.add(normalized);
    }
  }

  // Include stored spellings that catalog-match (e.g. IIT___RISERS ↔ IIT_RISERS).
  // Folders already do this via resolveFolderProductCodes; content lookup must too
  // or My Programs shows empty chapter folders while Super Admin still sees videos.
  const [storedContentCodes, storedFolderCodes] = await Promise.all([
    Content.distinct('productCode', {
      pathTopicFolderId: { $exists: true, $type: 'objectId' },
      isActive: { $ne: false },
    }),
    PathTopicFolder.distinct('productCode'),
  ]);
  for (const raw of [...storedContentCodes, ...storedFolderCodes]) {
    const normalized = normalizeProductCode(raw);
    if (!normalized) continue;
    if (codes.some((code) => productCodesMatchCatalog(code, raw))) {
      lookupCodes.add(normalized);
      const exact = String(raw || '').trim();
      if (exact) lookupCodes.add(exact);
    }
  }

  const codeList = [...lookupCodes];

  const contentQuery = {
    pathTopicFolderId: { $exists: true, $type: 'objectId' },
    isActive: { $ne: false },
    $or: [
      { contentChannel: 'learning_path' },
      { contentChannel: 'ott' },
      { contentChannel: 'curriculum' },
      { contentChannel: { $exists: false } },
      { contentChannel: null },
    ],
  };
  if (codeList.length) {
    contentQuery.productCode = codeList.length === 1 ? codeList[0] : { $in: codeList };
  }

  let query = Content.find(contentQuery).populate(
    'subject',
    'name isActive classNumber productCode board',
  );

  query = query.select(idsOnly ? LEARNING_PATH_IDS_ONLY_SELECT : LEARNING_PATH_BROWSE_SELECT);

  // No row cap — My Programs must include every folder-assigned video for licensed products.
  const rows = await query.sort({ catalogOrder: 1, createdAt: 1 }).lean();
  return rows.filter((row) => {
    const rowCode = normalizeProductCode(row.productCode || row.subject?.productCode);
    const rowName = typeof row.subject === 'object' ? row.subject?.name || '' : '';
    return codes.some((code) => productCodesMatchCatalog(code, rowCode, rowName));
  });
}

const ADMIN_LEARNING_PATH_CACHE_TTL_MS = 90_000;
const adminLearningPathCache = new Map();

function adminLearningPathCacheKey(adminId, options = {}) {
  const {
    subjectIdFilter = null,
    idsOnly = false,
    skipClassSync = false,
    classNumberFilter = null,
  } = options;
  const classKey = classNumberFilter ? normalizeClassNumberLabel(classNumberFilter) : '';
  return `${adminId}::${subjectIdFilter || ''}::${idsOnly ? '1' : '0'}::${skipClassSync ? '1' : '0'}::${classKey}`;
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
  const {
    subjectIdFilter = null,
    idsOnly = false,
    skipClassSync = false,
    classNumberFilter = null,
  } = options;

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
    classNumberFilter,
  });
  adminLearningPathCache.set(cacheKey, { at: Date.now(), data: loadResult });
  return loadResult;
}

async function loadAdminAssignedLearningPathContentsUncached(adminId, options = {}) {
  const {
    subjectIdFilter = null,
    idsOnly = false,
    skipClassSync = false,
    classNumberFilter = null,
  } = options;
  const wantClass = classNumberFilter ? normalizeClassNumberLabel(classNumberFilter) : '';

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
      const fastJobs = [];
      for (const assignment of assignments) {
        const productCode = normalizeProductCode(assignment.productCode);
        const slots = assignment.classLicenses?.length ? assignment.classLicenses : [];
        if (!slots.length) {
          pushPathBrowseContext(contexts, seenContextKeys, {
            productCode,
            classNum: '',
            librarySubjectIds: [],
            queryIds: [],
            activeIdSet: new Set(),
          });
          continue;
        }
        for (const slot of slots) {
          const classNum = normalizeClassNumberLabel(slot.classNumber);
          if (!classNum) continue;
          if (wantClass && classNum !== wantClass) continue;
          const key = `${productCode || 'none'}::${classNum}`;
          if (seenContextKeys.has(key)) continue;
          if (!isClassLicensedByAssignments(classNum, assignments)) continue;
          seenContextKeys.add(key);
          fastJobs.push({ productCode, classNum, key });
        }
      }

      const fastResults = await Promise.all(
        fastJobs.map(async ({ productCode, classNum }) => {
          let librarySubjectIds = await findCatalogSubjectIdsForClass(productCode, classNum);
          librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);
          const licensedSubjectNames = licensedSubjectsForClass(assignments, productCode, classNum);
          if (licensedSubjectNames?.length) {
            librarySubjectIds = await filterCatalogSubjectIdsByNames(
              librarySubjectIds,
              licensedSubjectNames,
            );
          }

          if (!librarySubjectIds.length) {
            return {
              classNum,
              productCode,
              librarySubjectIds: [],
              queryIds: [],
              activeIdSet: new Set(),
            };
          }

          const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
            board: boardUpperFast,
          });
          const queryIds = contentSubjectIds.length ? contentSubjectIds : librarySubjectIds;
          if (subjectIdFilter) {
            const filterOid = String(subjectIdFilter);
            const inScope =
              queryIds.some((id) => String(id) === filterOid) ||
              librarySubjectIds.some((id) => String(id) === filterOid);
            if (!inScope) return null;
          }
          return {
            classNum,
            productCode,
            librarySubjectIds,
            queryIds,
            activeIdSet: buildActiveSubjectIdSet(queryIds),
          };
        }),
      );
      for (const ctx of fastResults) {
        if (ctx) contexts.push(ctx);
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

  const buildClassContext = async (classDoc, classNum, productCode) => {
    const code = normalizeProductCode(productCode);
    if (assignments.length > 0 && !code) return null;
    if (!isClassLicensedByAssignments(classNum, assignments)) return null;

    let librarySubjectIds = await resolveLicensedClassSubjectIds(classDoc, assignments);
    librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

    const licensedSubjectNames = licensedSubjectsForClass(assignments, code, classNum);
    if (licensedSubjectNames?.length) {
      librarySubjectIds = await filterCatalogSubjectIdsByNames(
        librarySubjectIds,
        licensedSubjectNames,
      );
    }

    if (!librarySubjectIds.length) {
      return {
        classNum,
        productCode: code,
        librarySubjectIds: [],
        queryIds: [],
        activeIdSet: new Set(),
      };
    }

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
      if (!inScope) return null;
    }

    return {
      classNum,
      productCode: code,
      librarySubjectIds,
      queryIds,
      activeIdSet,
    };
  };

  if (!contexts.length) {
    const contextJobs = [];
    const queueJob = (classDoc, classNum, productCode) => {
      const code = normalizeProductCode(productCode);
      if (wantClass && classNum !== wantClass) return;
      const key = `${code || 'none'}::${classNum}`;
      if (seenContextKeys.has(key)) return;
      seenContextKeys.add(key);
      contextJobs.push({ classDoc, classNum, productCode: code });
    };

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
            queueJob(classDoc, classNum, productCode);
          }
        } else {
          for (const classDoc of adminClasses) {
            const classNum = normalizeClassNumberLabel(classDoc.classNumber);
            if (!classNum) continue;
            if (!isClassLicensedByAssignments(classNum, [assignment])) continue;
            queueJob(classDoc, classNum, productCode);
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
        queueJob(classDoc, classNum, productCode);
      }
    }

    const built = await Promise.all(
      contextJobs.map(({ classDoc, classNum, productCode }) =>
        buildClassContext(classDoc, classNum, productCode),
      ),
    );
    for (const ctx of built) {
      if (ctx) contexts.push(ctx);
    }
  }

  if (!contexts.length && !assignments.length) return [];

  const periodContentByProduct = assignments.length
    ? await loadPeriodContentIdsByProduct(assignments)
    : new Map();

  const pathFolderRows = assignments.length
    ? await loadLicensedPathFolderContentRows(assignments, idsOnly)
    : [];

  if (!contexts.length) {
    const merged = [];
    for (const row of pathFolderRows) {
      if (!rowMatchesSubjectFilter(row, subjectIdFilter)) continue;
      const productKey = normalizeProductCode(row.productCode || row.subject?.productCode);
      const contentClass = normalizeClassNumberLabel(classLabelFromContent(row));
      const folderId = serializePathTopicFolderId(row.pathTopicFolderId);
      if (idsOnly) {
        merged.push({
          _id: row._id,
          classNumber: contentClass || row.classNumber,
          productCode: productKey,
          subject: row.subject,
          contentChannel: row.contentChannel,
          pathTopicFolderId: folderId,
        });
      } else {
        merged.push({
          ...row,
          classNumber: contentClass || row.classNumber,
          productCode: productKey,
          pathTopicFolderId: folderId,
        });
      }
    }
    if (!idsOnly) {
      const { compareContentCatalogOrder } = await import('./catalogOrder.js');
      merged.sort(compareContentCatalogOrder);
    }
    return merged;
  }

  const allQueryIdStrs = new Set();
  for (const ctx of contexts) {
    for (const id of ctx.queryIds) allQueryIdStrs.add(String(id));
  }

  const allQueryOids = [...allQueryIdStrs]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  let allRows = [];
  if (allQueryOids.length) {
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
    contentQuery = contentQuery.select(
      idsOnly ? LEARNING_PATH_IDS_ONLY_SELECT : LEARNING_PATH_BROWSE_SELECT,
    );
    allRows = await contentQuery.sort({ catalogOrder: 1, createdAt: 1 }).lean();
  }

  const seen = new Set();
  const merged = [];

  for (const ctx of contexts) {
    const queryIdSet = new Set(ctx.queryIds.map((id) => String(id)));
    const regularRows = allRows.filter((r) => {
      const sid = String(r.subject?._id || r.subject || '');
      return queryIdSet.has(sid);
    });

    const pathRowsForCtx = pathFolderRows.filter((row) => pathFolderRowMatchesContext(row, ctx));

    let rows = [...regularRows, ...pathRowsForCtx];

    rows = [
      ...filterContentRowsForActiveCatalog(
        rows.filter((row) => !hasPathTopicFolder(row)),
        ctx.activeIdSet,
      ),
      ...rows.filter((row) => hasPathTopicFolder(row) && pathFolderRowMatchesContext(row, ctx)),
    ];

    rows = [
      ...filterContentsForStudentClass(
        rows.filter((row) => !hasPathTopicFolder(row)),
        ctx.classNum,
        ctx.librarySubjectIds,
      ),
      ...rows.filter((row) => hasPathTopicFolder(row) && pathFolderRowMatchesContext(row, ctx)),
    ];

    rows = [
      ...filterLearningContentsStrict(
        rows.filter((row) => !hasPathTopicFolder(row)),
        ctx.classNum,
        ctx.librarySubjectIds,
      ),
      ...rows.filter((row) => hasPathTopicFolder(row) && pathFolderRowMatchesContext(row, ctx)),
    ];
    rows = rows.filter((r) => productCodeMatchesRow(ctx.productCode, r));

    const productKey = normalizeProductCode(ctx.productCode);
    const periodIds = productKey ? periodContentByProduct.get(productKey) : null;
    if (periodIds?.size) {
      rows = rows.filter((r) => {
        if (hasPathTopicFolder(r)) return true;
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
      const contentClass = normalizeClassNumberLabel(classLabelFromContent(row));
      const resolvedClassNumber =
        contentClass || row.classNumber || (hasPathTopicFolder(row) ? undefined : ctx.classNum);
      if (idsOnly) {
        merged.push({
          _id: row._id,
          classNumber: resolvedClassNumber,
          productCode:
            productKey || normalizeProductCode(row.productCode || row.subject?.productCode) || '',
          subject: row.subject,
          contentChannel: row.contentChannel,
          pathTopicFolderId: serializePathTopicFolderId(row.pathTopicFolderId),
        });
      } else {
        merged.push({
          ...row,
          classNumber: resolvedClassNumber,
          productCode:
            productKey || normalizeProductCode(row.productCode || row.subject?.productCode) || '',
          pathTopicFolderId: serializePathTopicFolderId(row.pathTopicFolderId),
        });
      }
    }
  }

  // Path-folder rows can be product-wide — include only when class (if any) is licensed.
  if (pathFolderRows.length) {
    for (const row of pathFolderRows) {
      const key = String(row._id);
      if (seen.has(key)) continue;
      const productKey = normalizeProductCode(row.productCode || row.subject?.productCode);
      if (!productKey) continue;
      const licensed = assignments.some((assignment) =>
        productCodesMatchCatalog(assignment.productCode, productKey),
      );
      if (!licensed) continue;
      if (!rowMatchesLicensedAssignments(row, assignments)) continue;
      if (!rowMatchesSubjectFilter(row, subjectIdFilter)) continue;
      seen.add(key);
      const contentClass = normalizeClassNumberLabel(classLabelFromContent(row));
      const folderId = serializePathTopicFolderId(row.pathTopicFolderId);
      if (idsOnly) {
        merged.push({
          _id: row._id,
          classNumber: contentClass || row.classNumber,
          productCode: productKey,
          subject: row.subject,
          contentChannel: row.contentChannel,
          pathTopicFolderId: folderId,
        });
      } else {
        merged.push({
          ...row,
          classNumber: contentClass || row.classNumber,
          productCode: productKey,
          pathTopicFolderId: folderId,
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
