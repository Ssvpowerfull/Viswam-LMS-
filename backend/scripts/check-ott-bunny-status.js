/**
 * Audit OTT catalog videos: Bunny Stream + download URLs in MongoDB.
 * Run: node scripts/check-ott-bunny-status.js
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import Content from '../models/Content.js';
import {
  isBunnyStreamConfigured,
  isBunnyCdnConfigured,
  getBunnyConfig,
  mapUrlToBunnyCdnDownload,
} from '../services/bunnyOttService.js';
import { isCloudStorageEnabled } from '../services/cloud-storage.js';

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI not set');
    process.exit(1);
  }

  await mongoose.connect(uri);

  const bunny = getBunnyConfig();
  console.log('\n=== Server env (OTT cloud) ===');
  console.log('Bunny Stream configured:', isBunnyStreamConfigured());
  console.log('Bunny library ID:', bunny.streamLibraryId || '(missing)');
  console.log('Bunny CDN configured:', isBunnyCdnConfigured());
  console.log('Bunny CDN hostname:', bunny.cdnHostname || '(missing — downloads will use origin URL)');
  console.log('Spaces/S3 enabled:', isCloudStorageEnabled());
  console.log('Storage provider:', process.env.CLOUD_STORAGE_PROVIDER || 'local');
  console.log('SPACES_PUBLIC_BASE_URL:', process.env.SPACES_PUBLIC_BASE_URL || '(missing)');
  console.log('OTT_VIDEO_PUBLIC_BASE_URL:', process.env.OTT_VIDEO_PUBLIC_BASE_URL || '(missing)');

  const ottVideos = await Content.find({
    contentChannel: 'ott',
    isActive: { $ne: false },
  })
    .select('title fileUrl downloadUrl streamVideoId deliveryMode size createdAt')
    .sort({ createdAt: -1 })
    .lean();

  console.log(`\n=== OTT catalog (${ottVideos.length} videos) ===\n`);

  let withStream = 0;
  let withDownload = 0;
  let withNeither = 0;
  let localOnly = 0;

  for (const v of ottVideos) {
    const hasStream = Boolean(String(v.streamVideoId || '').trim());
    const hasDownload = Boolean(String(v.downloadUrl || '').trim());
    const file = String(v.fileUrl || '');
    const isLocal = file.startsWith('/uploads/');

    if (hasStream) withStream += 1;
    if (hasDownload) withDownload += 1;
    if (!hasStream && !hasDownload) withNeither += 1;
    if (isLocal && !hasDownload) localOnly += 1;

    const status =
      hasStream && hasDownload
        ? 'HYBRID'
        : hasStream
          ? 'STREAM'
          : hasDownload
            ? 'DOWNLOAD'
            : 'NOT PROVISIONED';

    console.log(`[${status}] ${v.title || 'Untitled'}`);
    console.log(`  id: ${v._id}`);
    if (hasStream) console.log(`  streamVideoId: ${v.streamVideoId}`);
    if (hasDownload) {
      console.log(`  downloadUrl (origin): ${v.downloadUrl.slice(0, 80)}...`);
      if (isBunnyCdnConfigured()) {
        console.log(`  client download: ${mapUrlToBunnyCdnDownload(v.downloadUrl).slice(0, 80)}...`);
      }
    }
    else console.log(`  fileUrl: ${file.slice(0, 80)}${file.length > 80 ? '...' : ''}`);
    console.log('');
  }

  console.log('=== Summary ===');
  console.log(`Total OTT videos: ${ottVideos.length}`);
  console.log(`With Bunny streamVideoId: ${withStream}`);
  console.log(`With downloadUrl: ${withDownload}`);
  console.log(`Not provisioned (no stream + no downloadUrl): ${withNeither}`);
  console.log(`Still on local /uploads only: ${localOnly}`);

  if (!isBunnyStreamConfigured()) {
    console.log('\n⚠ Bunny Stream env missing — videos will not get streamVideoId on provision.');
  }
  if (!isBunnyCdnConfigured()) {
    console.log('⚠ BUNNY_CDN_HOSTNAME missing — downloads will use Spaces/droplet URLs directly.');
  }
  if (!isCloudStorageEnabled()) {
    console.log('⚠ Spaces not configured — download origin may fall back to local fileUrl only.');
  }
  if (withNeither > 0) {
    console.log(
      `\n→ Re-sync unprovisioned videos: Super Admin → OTT Studio → "Sync to cloud" per video,`,
    );
    console.log('  or POST /api/super-admin/ott/content/:id/provision');
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
