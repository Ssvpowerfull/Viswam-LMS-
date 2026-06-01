import mongoose from 'mongoose';
import SchoolProductPeriodProgress from '../models/SchoolProductPeriodProgress.js';

function toOid(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) return null;
  return new mongoose.Types.ObjectId(String(id));
}

export async function getProgressMapForAdmin(adminId, periodIds = []) {
  if (!adminId || !periodIds.length) return new Map();
  const rows = await SchoolProductPeriodProgress.find({
    schoolAdminId: adminId,
    periodId: { $in: periodIds.map((id) => toOid(id)).filter(Boolean) },
  }).lean();

  const map = new Map();
  for (const row of rows) {
    map.set(String(row.periodId), {
      completedContentIds: (row.completedContentIds || []).map(String),
      completedAt: row.completedAt || null,
    });
  }
  return map;
}

export function attachProgressToPeriods(periods, progressMap) {
  return periods.map((p) => {
    const prog = progressMap.get(String(p.id)) || {
      completedContentIds: [],
      completedAt: null,
    };
    const total = p.contents?.length || 0;
    const completedSet = new Set(prog.completedContentIds);
    const completedCount = (p.contents || []).filter((c) => completedSet.has(String(c.id))).length;
    const allItemsDone = total > 0 && completedCount >= total;
    return {
      ...p,
      completedContentIds: prog.completedContentIds,
      completedCount,
      isPeriodComplete: !!prog.completedAt && allItemsDone,
      canMarkPeriodComplete: allItemsDone && !prog.completedAt,
    };
  });
}

export async function togglePeriodContentProgress(adminId, periodId, contentId, completed) {
  const adminOid = toOid(adminId);
  const periodOid = toOid(periodId);
  const contentOid = toOid(contentId);
  if (!adminOid || !periodOid || !contentOid) throw new Error('Invalid ids');

  let doc = await SchoolProductPeriodProgress.findOne({
    schoolAdminId: adminOid,
    periodId: periodOid,
  });

  if (!doc) {
    doc = await SchoolProductPeriodProgress.create({
      schoolAdminId: adminOid,
      periodId: periodOid,
      completedContentIds: [],
      completedAt: null,
    });
  }

  const ids = new Set((doc.completedContentIds || []).map(String));
  const cid = String(contentOid);
  if (completed) ids.add(cid);
  else ids.delete(cid);

  doc.completedContentIds = [...ids].map((id) => toOid(id)).filter(Boolean);
  if (doc.completedAt) doc.completedAt = null;
  await doc.save();
  return doc.toObject();
}

export async function markPeriodComplete(adminId, periodId, totalContentCount) {
  const adminOid = toOid(adminId);
  const periodOid = toOid(periodId);
  if (!adminOid || !periodOid) throw new Error('Invalid ids');

  const doc = await SchoolProductPeriodProgress.findOne({
    schoolAdminId: adminOid,
    periodId: periodOid,
  });
  if (!doc) throw new Error('Complete each item before marking the period done');

  const done = (doc.completedContentIds || []).length;
  if (totalContentCount > 0 && done < totalContentCount) {
    throw new Error('Mark every item complete before finishing this period');
  }

  doc.completedAt = new Date();
  await doc.save();
  return doc.toObject();
}

export async function restudyPeriod(adminId, periodId) {
  const adminOid = toOid(adminId);
  const periodOid = toOid(periodId);
  if (!adminOid || !periodOid) throw new Error('Invalid ids');

  await SchoolProductPeriodProgress.findOneAndUpdate(
    { schoolAdminId: adminOid, periodId: periodOid },
    { $set: { completedContentIds: [], completedAt: null } },
    { upsert: true },
  );
  return { reset: true };
}
