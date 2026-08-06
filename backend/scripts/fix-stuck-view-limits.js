/**
 * One-time repair for OttVideoView rows that got permanently locked because a
 * view cap was attached to a row that already had more historical views than
 * the new cap allows (see ottStreamService.js getViewRecord fix). That state
 * (totalViews > maxViews) can't occur under normal operation, so any row
 * matching it is evidence of the bug — reset totalViews to 0 so the cap
 * applies going forward instead of permanently locking the video.
 *
 * Usage: node scripts/fix-stuck-view-limits.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import OttVideoView from '../models/OttVideoView.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI missing in backend/.env');
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  const stuck = await OttVideoView.find({
    maxViews: { $ne: null },
    $expr: { $gt: ['$totalViews', '$maxViews'] },
  }).lean();

  console.log(`Found ${stuck.length} stuck row(s):`);
  for (const row of stuck) {
    console.log(
      `  userId=${row.userId} contentId=${row.contentId} schoolId=${row.schoolId} totalViews=${row.totalViews} maxViews=${row.maxViews}`,
    );
  }

  if (stuck.length > 0) {
    const result = await OttVideoView.updateMany(
      { _id: { $in: stuck.map((r) => r._id) } },
      { $set: { totalViews: 0 } },
    );
    console.log(`Reset totalViews to 0 on ${result.modifiedCount} row(s).`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
