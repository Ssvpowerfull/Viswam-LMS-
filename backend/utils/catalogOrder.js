import mongoose from 'mongoose';
import Content from '../models/Content.js';
import { normalizeProductCode } from '../constants/products.js';

function scopeQuery({ subjectId, classNumber, contentChannel, productCode, pathTopicFolderId }) {
  const folderId = String(pathTopicFolderId || '').trim();
  if (folderId && mongoose.Types.ObjectId.isValid(folderId)) {
    const q = {
      pathTopicFolderId: folderId,
      isActive: { $ne: false },
    };
    if (contentChannel) q.contentChannel = contentChannel;
    return q;
  }

  const q = {
    subject: subjectId,
    isActive: { $ne: false },
  };
  if (contentChannel) q.contentChannel = contentChannel;
  const cn = String(classNumber || '').trim();
  if (cn) q.classNumber = cn;
  const code = normalizeProductCode(productCode);
  if (code) q.productCode = code;
  return q;
}

/** Next slot in a subject/class/channel group (1-based sequence). */
export async function nextCatalogOrder({
  subjectId,
  classNumber,
  contentChannel,
  productCode,
  pathTopicFolderId,
}) {
  if (!subjectId && !pathTopicFolderId) return 1;
  const q = scopeQuery({ subjectId, classNumber, contentChannel, productCode, pathTopicFolderId });
  const max = await Content.findOne(q)
    .sort({ catalogOrder: -1, createdAt: -1 })
    .select('catalogOrder')
    .lean();
  const current = typeof max?.catalogOrder === 'number' && max.catalogOrder > 0 ? max.catalogOrder : 0;
  return current + 1;
}

/** Preserve order when re-uploading after soft-delete (pass replacesContentId from studio). */
export async function resolveCatalogOrderForCreate({
  subjectId,
  classNumber,
  contentChannel,
  productCode,
  pathTopicFolderId,
  replacesContentId,
}) {
  if (replacesContentId && mongoose.Types.ObjectId.isValid(String(replacesContentId))) {
    const old = await Content.findById(replacesContentId).select('catalogOrder').lean();
    if (old && typeof old.catalogOrder === 'number' && old.catalogOrder > 0) {
      return old.catalogOrder;
    }
  }
  return nextCatalogOrder({
    subjectId,
    classNumber,
    contentChannel,
    productCode,
    pathTopicFolderId,
  });
}

export function compareContentCatalogOrder(a, b) {
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 || ob > 0) {
    if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
    if (oa > 0 && ob === 0) return -1;
    if (oa === 0 && ob > 0) return 1;
    const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return String(a?.title || '').localeCompare(String(b?.title || ''), undefined, {
      numeric: true,
    });
  }

  const periodFrom = (row) => {
    const fields = [row?.title, row?.chapter, row?.module];
    for (const value of fields) {
      const t = String(value || '').trim();
      if (!t) continue;
      const period = t.match(/\bperiod\b[\s:\-–—]*(\d+)/i);
      if (period?.[1]) {
        const n = parseInt(period[1], 10);
        if (!Number.isNaN(n)) return n;
      }
    }
    return null;
  };

  const periodA = periodFrom(a);
  const periodB = periodFrom(b);
  if (periodA !== null && periodB !== null && periodA !== periodB) return periodA - periodB;
  if (periodA !== null && periodB === null) return -1;
  if (periodA === null && periodB !== null) return 1;

  const sequenceFrom = (row) => {
    const fields = [row?.title, row?.chapter, row?.module];
    for (const value of fields) {
      const t = String(value || '').trim();
      if (!t) continue;
      const period = t.match(/\bperiod\b[\s:\-–—]*(\d+)/i);
      if (period?.[1]) {
        const n = parseInt(period[1], 10);
        if (!Number.isNaN(n)) return n;
      }
      const unit = t.match(/\bunit\b[\s:\-–—]*(\d+)/i);
      if (unit?.[1]) {
        const n = parseInt(unit[1], 10);
        if (!Number.isNaN(n)) return n;
      }
      const chapter = t.match(/\bchapter\b[\s:\-–—]*(\d+)/i);
      if (chapter?.[1]) {
        const n = parseInt(chapter[1], 10);
        if (!Number.isNaN(n)) return n;
      }
    }
    return null;
  };

  const sa = sequenceFrom(a);
  const sb = sequenceFrom(b);
  if (sa !== null && sb !== null && sa !== sb) return sa - sb;
  if (sa !== null && sb === null) return -1;
  if (sa === null && sb !== null) return 1;

  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return String(a?.title || '').localeCompare(String(b?.title || ''), undefined, {
    numeric: true,
  });
}
