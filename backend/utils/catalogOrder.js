import mongoose from 'mongoose';
import Content from '../models/Content.js';
import { normalizeProductCode } from '../constants/products.js';

function scopeQuery({ subjectId, classNumber, contentChannel, productCode }) {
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
export async function nextCatalogOrder({ subjectId, classNumber, contentChannel, productCode }) {
  if (!subjectId) return 1;
  const q = scopeQuery({ subjectId, classNumber, contentChannel, productCode });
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
  replacesContentId,
}) {
  if (replacesContentId && mongoose.Types.ObjectId.isValid(String(replacesContentId))) {
    const old = await Content.findById(replacesContentId).select('catalogOrder').lean();
    if (old && typeof old.catalogOrder === 'number' && old.catalogOrder > 0) {
      return old.catalogOrder;
    }
  }
  return nextCatalogOrder({ subjectId, classNumber, contentChannel, productCode });
}

export function compareContentCatalogOrder(a, b) {
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
  if (oa > 0 && ob === 0) return -1;
  if (oa === 0 && ob > 0) return 1;
  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  return ta - tb;
}
