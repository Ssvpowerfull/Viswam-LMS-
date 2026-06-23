import mongoose from 'mongoose';
import ProductPeriod from '../models/ProductPeriod.js';
import Content from '../models/Content.js';
import Product from '../models/Product.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
} from '../utils/activeCatalog.js';

function sortPeriodItems(items = []) {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

function collectContentIdsFromPeriod(p) {
  const ids = new Set();
  for (const it of p.items || []) {
    if (it.contentId) ids.add(String(it.contentId));
  }
  for (const st of p.subtopics || []) {
    for (const it of st.items || []) {
      if (it.contentId) ids.add(String(it.contentId));
    }
  }
  return ids;
}

function mapItemsToContents(items, byId, listOnly = false) {
  return sortPeriodItems(items || [])
    .map((it) => {
      const row = byId.get(String(it.contentId));
      if (!row) return null;
      const base = {
        id: String(row._id),
        title: row.title,
        type: row.type,
        contentChannel: row.contentChannel || 'curriculum',
        subjectId: String(row.subject?._id || row.subject || ''),
        subjectName: row.subject?.name || '',
        classNumber: row.classNumber || row.subject?.classNumber,
        sortOrder: it.sortOrder,
      };
      if (listOnly) {
        return {
          ...base,
          description: row.description || '',
          fileUrl: row.fileUrl,
        };
      }
      return {
        ...base,
        description: row.description || '',
        fileUrl: row.fileUrl,
        fileUrls: row.fileUrls,
        thumbnailUrl: row.thumbnailUrl,
        topic: row.topic,
        chapter: row.chapter,
      };
    })
    .filter(Boolean);
}

export async function hydrateProductPeriodContents(periods, opts = {}) {
  const allIds = new Set();
  for (const p of periods) {
    for (const id of collectContentIdsFromPeriod(p)) {
      allIds.add(id);
    }
  }

  let byId = new Map();
  if (allIds.size) {
    let contentQuery = Content.find({ _id: { $in: [...allIds] }, isActive: { $ne: false } });
    if (opts.listOnly) {
      contentQuery = contentQuery.select(
        '_id title type contentChannel classNumber subject topic chapter description fileUrl fileUrls thumbnailUrl',
      );
    }
    let rows = await contentQuery
      .populate('subject', 'name classNumber productCode board isActive')
      .lean();

    if (opts.activeIdSet) {
      rows = filterContentRowsForActiveCatalog(rows, opts.activeIdSet);
    }

    byId = new Map(rows.map((r) => [String(r._id), r]));
  }

  return periods.map((p) => {
    const useSubtopics =
      opts.periodModeByCode?.get(normalizeProductCode(p.productCode)) ?? !!opts.periodUseSubtopics;
    return formatPeriodRow(p, byId, useSubtopics, !!opts.listOnly);
  });
}

function formatPeriodRow(p, byId, periodUseSubtopics = false, listOnly = false) {
  const legacyContents = mapItemsToContents(p.items, byId, listOnly);
  const allSubtopics = sortPeriodItems(p.subtopics || []).map((st) => {
    const contents = mapItemsToContents(st.items, byId, listOnly);
    return {
      id: String(st._id),
      label: st.label,
      sortOrder: st.sortOrder ?? 0,
      description: st.description || '',
      contents,
      contentCount: contents.length,
    };
  });

  const useSubtopicLayout = periodUseSubtopics && allSubtopics.length > 0;
  const subtopics = useSubtopicLayout ? allSubtopics : [];
  const contents = useSubtopicLayout
    ? allSubtopics.flatMap((st) => st.contents)
    : legacyContents.length
      ? legacyContents
      : allSubtopics.flatMap((st) => st.contents);

  return {
    id: String(p._id),
    productCode: p.productCode,
    label: p.label,
    sortOrder: p.sortOrder ?? 0,
    description: p.description || '',
    isActive: p.isActive !== false,
    periodUseSubtopics: !!periodUseSubtopics,
    subtopics,
    contents,
    contentCount: contents.length,
  };
}

const STUDIO_CHANNELS = ['curriculum', 'learning_path', null, ''];
const OTT_CHANNELS = ['ott'];

export async function loadProductPeriodContentOptions(
  productCode,
  query = '',
  { classNumber, subjectId, source } = {},
) {
  const code = normalizeProductCode(productCode);
  if (!code) return [];

  const product = await Product.findOne({ code }).lean();
  if (!product) return [];

  const Subject = (await import('../models/Subject.js')).default;
  const subjectFilter = {
    productCode: code,
    isActive: { $ne: false },
    name: { $not: /__deleted__/ },
  };

  if (subjectId && mongoose.Types.ObjectId.isValid(String(subjectId))) {
    subjectFilter._id = subjectId;
  } else if (classNumber) {
    const cn = String(classNumber).replace(/\D/g, '') || String(classNumber).trim();
    const variants = new Set([cn, String(classNumber).trim()]);
    if (cn) variants.add(String(parseInt(cn, 10)));
    subjectFilter.$or = [...variants].filter(Boolean).map((v) => ({ classNumber: v }));
  }

  const subjects = await Subject.find(subjectFilter).select('_id').lean();

  const subjectIds = subjects.map((s) => s._id);
  if (!subjectIds.length) return [];

  const channelFilter =
    source === 'ott'
      ? { $in: OTT_CHANNELS }
      : source === 'studio'
        ? { $in: STUDIO_CHANNELS }
        : { $in: [...STUDIO_CHANNELS, ...OTT_CHANNELS] };

  let rows = await Content.find({
    subject: { $in: subjectIds },
    isActive: { $ne: false },
    contentChannel: channelFilter,
  })
    .select('_id title type contentChannel classNumber subject topic chapter description updatedAt')
    .populate('subject', 'name classNumber productCode')
    .sort({ catalogOrder: 1, updatedAt: -1 })
    .limit(200)
    .lean();

  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (q) {
    rows = rows.filter((r) => {
      const hay = [r.title, r.description, r.topic, r.chapter, r.subject?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  return rows.slice(0, 80).map((r) => ({
    id: String(r._id),
    title: r.title,
    type: r.type,
    contentChannel: r.contentChannel,
    subjectName: r.subject?.name,
    classNumber: r.classNumber || r.subject?.classNumber,
    topic: r.topic,
  }));
}

export async function listProductPeriods(productCode) {
  const code = normalizeProductCode(productCode);
  if (!code) return [];
  const [periods, product] = await Promise.all([
    ProductPeriod.find({ productCode: code }).sort({ sortOrder: 1, createdAt: 1 }).lean(),
    Product.findOne({ code }).select('periodUseSubtopics').lean(),
  ]);
  return hydrateProductPeriodContents(periods, {
    periodUseSubtopics: !!product?.periodUseSubtopics,
    listOnly: true,
  });
}

function filterRawPeriodsByAllowedContent(periods, allowedSet) {
  if (!allowedSet?.size) return [];
  return periods
    .map((p) => {
      const items = (p.items || []).filter(
        (it) => it?.contentId && allowedSet.has(String(it.contentId)),
      );
      const subtopics = (p.subtopics || [])
        .map((st) => ({
          ...st,
          items: (st.items || []).filter(
            (it) => it?.contentId && allowedSet.has(String(it.contentId)),
          ),
        }))
        .filter((st) => (st.items || []).length > 0);
      return { ...p, items, subtopics };
    })
    .filter(
      (p) =>
        (p.items || []).length > 0 ||
        (p.subtopics || []).some((st) => (st.items || []).length > 0),
    );
}

export async function listProductPeriodsForProductCodes(productCodes = [], opts = {}) {
  const codes = [...new Set(productCodes.map(normalizeProductCode).filter(Boolean))];
  if (!codes.length) return [];
  const [periods, products] = await Promise.all([
    ProductPeriod.find({
      productCode: { $in: codes },
      isActive: { $ne: false },
    })
      .sort({ productCode: 1, sortOrder: 1, createdAt: 1 })
      .lean(),
    Product.find({ code: { $in: codes } }).select('code periodUseSubtopics').lean(),
  ]);
  const periodModeByCode = new Map(
    products.map((p) => [normalizeProductCode(p.code), !!p.periodUseSubtopics]),
  );
  return hydrateProductPeriodContents(periods, { periodModeByCode, listOnly: opts.listOnly });
}

/** Licensed periods with content filtered to allowed IDs before hydration (faster list endpoints). */
export async function listProductPeriodsForProductCodesFiltered(
  productCodes = [],
  allowedContentIds,
  opts = {},
) {
  const codes = [...new Set(productCodes.map(normalizeProductCode).filter(Boolean))];
  if (!codes.length) return [];

  const allowedSet =
    allowedContentIds instanceof Set
      ? allowedContentIds
      : new Set([...(allowedContentIds || [])].map(String));
  if (!allowedSet.size) return [];

  const [periods, products] = await Promise.all([
    ProductPeriod.find({
      productCode: { $in: codes },
      isActive: { $ne: false },
    })
      .sort({ productCode: 1, sortOrder: 1, createdAt: 1 })
      .lean(),
    Product.find({ code: { $in: codes } }).select('code periodUseSubtopics').lean(),
  ]);

  const filtered = filterRawPeriodsByAllowedContent(periods, allowedSet);
  const periodModeByCode = new Map(
    products.map((p) => [normalizeProductCode(p.code), !!p.periodUseSubtopics]),
  );
  return hydrateProductPeriodContents(filtered, {
    periodModeByCode,
    listOnly: opts.listOnly !== false,
  });
}

export async function createProductPeriod({ productCode, label, description, sortOrder }) {
  const code = normalizeProductCode(productCode);
  if (!code) throw new Error('Product is required');
  const product = await Product.findOne({ code });
  if (!product) throw new Error('Product not found');
  if (!label?.trim()) throw new Error('Period label is required');

  const count = await ProductPeriod.countDocuments({ productCode: code });
  const period = await ProductPeriod.create({
    productCode: code,
    label: label.trim(),
    description: String(description || '').trim(),
    sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : count,
    items: [],
  });

  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}

export async function updateProductPeriod(id, payload) {
  const period = await ProductPeriod.findById(id);
  if (!period) throw new Error('Period not found');

  if (payload.label !== undefined) period.label = String(payload.label).trim();
  if (payload.description !== undefined) period.description = String(payload.description).trim();
  if (payload.sortOrder !== undefined) period.sortOrder = Number(payload.sortOrder);
  if (payload.isActive !== undefined) period.isActive = Boolean(payload.isActive);

  await period.save();
  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}

export async function deleteProductPeriod(id) {
  const deleted = await ProductPeriod.findByIdAndDelete(id);
  if (!deleted) throw new Error('Period not found');
  return { id: String(deleted._id) };
}

async function contentIdsAllowedForProduct(code, contentIds = []) {
  const ids = [...new Set((Array.isArray(contentIds) ? contentIds : []).map(String))]
    .filter((cid) => mongoose.Types.ObjectId.isValid(cid));
  if (!ids.length) return [];

  const Subject = (await import('../models/Subject.js')).default;
  const subjectRows = await Subject.find({
    productCode: code,
    isActive: { $ne: false },
    name: { $not: /__deleted__/ },
  })
    .select('_id')
    .lean();
  const subjectIdSet = new Set(subjectRows.map((s) => String(s._id)));

  const rows = await Content.find({
    _id: { $in: ids },
    isActive: { $ne: false },
    contentChannel: { $in: [...STUDIO_CHANNELS, ...OTT_CHANNELS] },
  })
    .select('_id subject')
    .lean();

  return rows
    .filter((r) => subjectIdSet.has(String(r.subject)))
    .map((r) => String(r._id));
}

export async function setProductPeriodContents(id, contentIds = [], productCode) {
  const period = await ProductPeriod.findById(id);
  if (!period) throw new Error('Period not found');

  const code = normalizeProductCode(productCode || period.productCode);
  if (code !== normalizeProductCode(period.productCode)) {
    throw new Error('Product mismatch for this period');
  }

  const allowedSet = new Set(await contentIdsAllowedForProduct(code, contentIds));

  const items = (Array.isArray(contentIds) ? contentIds : [])
    .map((cid, index) => String(cid))
    .filter((cid) => mongoose.Types.ObjectId.isValid(cid) && allowedSet.has(cid))
    .map((contentId, index) => ({ contentId, sortOrder: index }));

  period.items = items;
  await period.save();

  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}

export async function createProductPeriodSubtopic(periodId, { label, description }) {
  const period = await ProductPeriod.findById(periodId);
  if (!period) throw new Error('Period not found');
  if (!label?.trim()) throw new Error('Subtopic label is required');

  const count = (period.subtopics || []).length;
  period.subtopics.push({
    label: label.trim(),
    description: String(description || '').trim(),
    sortOrder: count,
    items: [],
  });
  await period.save();

  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}

export async function deleteProductPeriodSubtopic(periodId, subtopicId) {
  const period = await ProductPeriod.findById(periodId);
  if (!period) throw new Error('Period not found');

  const before = (period.subtopics || []).length;
  period.subtopics = (period.subtopics || []).filter(
    (st) => String(st._id) !== String(subtopicId),
  );
  if (period.subtopics.length === before) throw new Error('Subtopic not found');
  await period.save();

  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}

export async function setProductPeriodSubtopicContents(
  periodId,
  subtopicId,
  contentIds = [],
  productCode,
) {
  const period = await ProductPeriod.findById(periodId);
  if (!period) throw new Error('Period not found');

  const subtopic = (period.subtopics || []).find((st) => String(st._id) === String(subtopicId));
  if (!subtopic) throw new Error('Subtopic not found');

  const code = normalizeProductCode(productCode || period.productCode);
  if (code !== normalizeProductCode(period.productCode)) {
    throw new Error('Product mismatch for this period');
  }

  const allowedSet = new Set(await contentIdsAllowedForProduct(code, contentIds));

  subtopic.items = (Array.isArray(contentIds) ? contentIds : [])
    .map((cid) => String(cid))
    .filter((cid) => mongoose.Types.ObjectId.isValid(cid) && allowedSet.has(cid))
    .map((contentId, index) => ({ contentId, sortOrder: index }));

  await period.save();

  const [data] = await hydrateProductPeriodContents([period.toObject()]);
  return data;
}
