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

export async function hydrateProductPeriodContents(periods, { activeIdSet } = {}) {
  const allIds = new Set();
  for (const p of periods) {
    for (const it of p.items || []) {
      if (it.contentId) allIds.add(String(it.contentId));
    }
  }
  if (!allIds.size) {
    return periods.map((p) => formatPeriodRow(p, []));
  }

  let rows = await Content.find({ _id: { $in: [...allIds] }, isActive: { $ne: false } })
    .populate('subject', 'name classNumber productCode board isActive')
    .lean();

  if (activeIdSet) {
    rows = filterContentRowsForActiveCatalog(rows, activeIdSet);
  }

  const byId = new Map(rows.map((r) => [String(r._id), r]));

  return periods.map((p) => {
    const ordered = sortPeriodItems(p.items || []);
    const contents = ordered
      .map((it) => {
        const row = byId.get(String(it.contentId));
        if (!row) return null;
        return {
          id: String(row._id),
          title: row.title,
          description: row.description || '',
          type: row.type,
          contentChannel: row.contentChannel || 'curriculum',
          fileUrl: row.fileUrl,
          fileUrls: row.fileUrls,
          thumbnailUrl: row.thumbnailUrl,
          topic: row.topic,
          chapter: row.chapter,
          subjectId: String(row.subject?._id || row.subject || ''),
          subjectName: row.subject?.name || '',
          classNumber: row.classNumber || row.subject?.classNumber,
          sortOrder: it.sortOrder,
        };
      })
      .filter(Boolean);
    return formatPeriodRow(p, contents);
  });
}

function formatPeriodRow(p, contents) {
  return {
    id: String(p._id),
    productCode: p.productCode,
    label: p.label,
    sortOrder: p.sortOrder ?? 0,
    description: p.description || '',
    isActive: p.isActive !== false,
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
    .populate('subject', 'name classNumber productCode')
    .sort({ updatedAt: -1 })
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
  const periods = await ProductPeriod.find({ productCode: code })
    .sort({ sortOrder: 1, createdAt: 1 })
    .lean();
  return hydrateProductPeriodContents(periods);
}

export async function listProductPeriodsForProductCodes(productCodes = []) {
  const codes = [...new Set(productCodes.map(normalizeProductCode).filter(Boolean))];
  if (!codes.length) return [];
  const periods = await ProductPeriod.find({
    productCode: { $in: codes },
    isActive: { $ne: false },
  })
    .sort({ productCode: 1, sortOrder: 1, createdAt: 1 })
    .lean();
  return hydrateProductPeriodContents(periods);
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
