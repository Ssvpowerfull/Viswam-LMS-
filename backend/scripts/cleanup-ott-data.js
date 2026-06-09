/**
 * Wipe OTT catalog + related download/stream tracking only (not users/schools).
 * Usage: node scripts/cleanup-ott-data.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import Content from '../models/Content.js';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttWatchlistItem from '../models/OttWatchlistItem.js';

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

  const ottContent = await Content.deleteMany({ contentChannel: 'ott' });
  const downloads = await OttDownload.deleteMany({});
  const views = await OttVideoView.deleteMany({});
  const progress = await OttWatchProgress.deleteMany({});
  const watchlist = await OttWatchlistItem.deleteMany({});

  console.log('OTT cleanup complete:');
  console.log('  Content (ott):', ottContent.deletedCount);
  console.log('  OttDownload:', downloads.deletedCount);
  console.log('  OttVideoView:', views.deletedCount);
  console.log('  OttWatchProgress:', progress.deletedCount);
  console.log('  OttWatchlistItem:', watchlist.deletedCount);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
