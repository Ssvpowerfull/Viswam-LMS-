/**
 * One-time sync: push all local /uploads/content/*.mp4 to production mirror endpoint.
 * Usage: node scripts/sync-ott-videos-to-production.mjs
 * Requires OTT_VIDEO_MIRROR_URL + OTT_VIDEO_MIRROR_SECRET in backend/.env
 */
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { mirrorOttVideoToRemote } from '../services/ottVideoStorage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const contentDir = path.join(__dirname, '..', 'uploads', 'content');
const files = await fs.readdir(contentDir).catch(() => []);

let ok = 0;
let fail = 0;
for (const name of files) {
  if (!/\.(mp4|webm|mov|m4v|mkv)$/i.test(name)) continue;
  const localPath = path.join(contentDir, name);
  const fileUrl = `/uploads/content/${name}`;
  const result = await mirrorOttVideoToRemote(localPath, fileUrl);
  if (result.mirrored) {
    ok += 1;
    console.log('OK', name);
  } else {
    fail += 1;
    console.log('SKIP/FAIL', name, result.reason || '');
  }
}

console.log(`Done. synced=${ok} failed=${fail}`);
