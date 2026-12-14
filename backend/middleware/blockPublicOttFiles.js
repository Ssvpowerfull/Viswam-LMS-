import path from 'path';
import Content from '../models/Content.js';

const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.m3u8', '.ts']);
const CACHE_MS = 60_000;
const cache = new Map();

/** File name of a requested /uploads video, decoded and normalised; null when it is not a video. */
export function uploadVideoBasename(reqPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(reqPath || ''));
  } catch {
    return null;
  }
  const name = path.posix.basename(path.posix.normalize(decoded.replace(/\\/g, '/')));
  return VIDEO_EXT.has(path.posix.extname(name).toLowerCase()) ? name : null;
}

async function isOttFile(name) {
  const key = name.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.ott;
  const tail = new RegExp(`/${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?.*)?$`, 'i');
  const ott = Boolean(
    await Content.exists({ contentChannel: 'ott', $or: [{ fileUrl: tail }, { downloadUrl: tail }] }),
  );
  cache.set(key, { at: Date.now(), ott });
  return ott;
}

/**
 * OTT videos are watched through signed Bunny links and the authenticated download route, which enforce
 * licence, view limits and quota. Their origin copies in uploads/ must not be public (S-3); other
 * uploads (PDFs, thumbnails, Content Studio videos) stay public. 404 so the file's existence is not confirmed.
 */
export async function blockPublicOttFiles(req, res, next) {
  const name = uploadVideoBasename(req.path);
  if (!name) return next();
  try {
    if (await isOttFile(name)) return res.status(404).end();
  } catch (err) {
    console.error('[uploads] OTT file check failed', err?.message || err);
    return res.status(503).end();
  }
  return next();
}
