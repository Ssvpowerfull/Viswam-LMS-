import OttDownload from '../models/OttDownload.js';
import OttDownloadTransfer from '../models/OttDownloadTransfer.js';
import { currentMonthKey } from './ottDownloadService.js';

function chunkBytes(chunk, encoding) {
  if (chunk == null || typeof chunk === 'function') return 0;
  if (typeof chunk === 'string') return Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : 'utf8');
  return Number(chunk.byteLength ?? chunk.length ?? 0) || 0;
}

/** Add delivered bytes to this month's ledger row (school comes from the user's entitlement). */
export async function recordOttTransfer({ userId, contentId, bytes, at = new Date() }) {
  const counted = Math.max(0, Math.floor(Number(bytes) || 0));
  if (!counted) return false;
  const entitlement = await OttDownload.findOne({ userId, contentId }).select('schoolId').lean();
  if (!entitlement?.schoolId) {
    console.warn('OTT ledger: download served without an entitlement row; not counted', { userId: String(userId), contentId: String(contentId) });
    return false;
  }
  await OttDownloadTransfer.updateOne(
    { userId, contentId, monthKey: currentMonthKey(at) },
    { $inc: { bytes: counted }, $set: { lastTransferAt: at }, $setOnInsert: { schoolId: entitlement.schoolId } },
    { upsert: true },
  );
  return true;
}

/**
 * HUI-103: count what this download response actually delivers. Only a response that finished (all bytes
 * flushed, 200/206) counts; an aborted transfer counts nothing, and a resumed (Range) download counts each
 * completed slice — so the quota follows real downloads, including re-downloads in a later month.
 */
export function trackOttTransfer(res, { userId, contentId }, record = recordOttTransfer) {
  let sent = 0;
  const write = res.write;
  const end = res.end;
  res.write = function trackedWrite(chunk, encoding, ...rest) {
    sent += chunkBytes(chunk, encoding);
    return write.call(this, chunk, encoding, ...rest);
  };
  res.end = function trackedEnd(chunk, encoding, ...rest) {
    sent += chunkBytes(chunk, encoding);
    return end.call(this, chunk, encoding, ...rest);
  };
  res.once('finish', () => {
    if (res.statusCode !== 200 && res.statusCode !== 206) return;
    record({ userId, contentId, bytes: sent }).catch((err) =>
      console.error('OTT ledger: could not record download bytes', err),
    );
  });
}
