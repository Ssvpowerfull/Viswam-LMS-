/**
 * HUI-103 one-off: seed this month's quota ledger from entitlement rows created this month, so school meters do
 * not drop to 0 when the ledger replaces entitlement-based counting. Idempotent ($max), safe to re-run.
 * Usage: node scripts/backfill-ott-transfer-ledger.mjs [YYYY-MM]   (uses MONGO_URI from the environment)
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import OttDownload from '../models/OttDownload.js';
import OttDownloadTransfer from '../models/OttDownloadTransfer.js';
import { currentMonthKey } from '../services/ottDownloadService.js';

const monthKey = process.argv[2] || currentMonthKey();
if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error(`Bad month "${monthKey}" — expected YYYY-MM`);
if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');

await mongoose.connect(process.env.MONGO_URI);
const rows = await OttDownload.find({ monthKey }).select('userId schoolId contentId bytes createdAt').lean();
let upserts = 0;
for (const r of rows) {
  if (!r.schoolId || !(r.bytes > 0)) continue;
  await OttDownloadTransfer.updateOne(
    { userId: r.userId, contentId: r.contentId, monthKey },
    { $max: { bytes: r.bytes }, $setOnInsert: { schoolId: r.schoolId, lastTransferAt: r.createdAt } },
    { upsert: true },
  );
  upserts += 1;
}
console.log(`OTT ledger backfill ${monthKey}: ${rows.length} entitlement rows, ${upserts} ledger rows written`);
await mongoose.disconnect();
