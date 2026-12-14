import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { signSpacesUrl } from './cloud-storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.join(__dirname, '..', 'uploads');

const OTT_VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv']);

export function ottVideoPublicBase() {
  return String(process.env.OTT_VIDEO_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
}

export function ottVideoMirrorBase() {
  return String(process.env.OTT_VIDEO_MIRROR_URL || '').trim().replace(/\/+$/, '');
}

export function ottVideoMirrorSecret() {
  return String(process.env.OTT_VIDEO_MIRROR_SECRET || '').trim();
}

/** True for stored paths like /uploads/content/video.mp4 */
export function isOttVideoUploadPath(fileUrl) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return false;
  let pathname = raw;
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      pathname = new URL(raw).pathname;
    } catch {
      return false;
    }
  }
  if (!pathname.startsWith('/uploads/content/')) return false;
  const ext = path.extname(pathname).toLowerCase();
  return OTT_VIDEO_EXT.has(ext);
}

export function isVideoMimeType(mimeType) {
  return String(mimeType || '').toLowerCase().startsWith('video/');
}

/** Canonical public URL for OTT video files (shared across local + production). */
export function resolveOttVideoPublicUrl(fileUrl) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;

  const base = ottVideoPublicBase();
  if (base && isOttVideoUploadPath(raw)) {
    return `${base}${raw.startsWith('/') ? raw : `/${raw}`}`;
  }
  return raw;
}

function uploadsRelativeFromFileUrl(fileUrl) {
  const raw = String(fileUrl || '').trim();
  let pathname = raw;
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      pathname = new URL(raw).pathname;
    } catch {
      return null;
    }
  }
  const idx = pathname.indexOf('/uploads/');
  if (idx === -1) return null;
  const rel = pathname.slice(idx + '/uploads/'.length);
  if (!rel || rel.includes('..')) return null;
  return rel;
}

/** Push a freshly uploaded OTT video to the production server (local dev → production). */
export async function mirrorOttVideoToRemote(localPath, fileUrl) {
  const mirrorBase = ottVideoMirrorBase();
  const secret = ottVideoMirrorSecret();
  if (!mirrorBase || !secret) return { mirrored: false, reason: 'mirror_not_configured' };

  const rel = uploadsRelativeFromFileUrl(fileUrl);
  if (!rel || !rel.startsWith('content/')) {
    return { mirrored: false, reason: 'not_ott_video_path' };
  }

  const selfBase = String(process.env.PUBLIC_API_URL || process.env.API_PUBLIC_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (selfBase && mirrorBase === selfBase) {
    return { mirrored: false, reason: 'already_canonical_server' };
  }

  try {
    const buffer = await fs.readFile(localPath);
    const form = new FormData();
    form.append('relativePath', rel);
    form.append('file', new Blob([buffer]), path.basename(localPath));

    const res = await fetch(`${mirrorBase}/api/internal/ott-video-mirror`, {
      method: 'POST',
      headers: { 'X-Ott-Video-Mirror-Secret': secret },
      body: form,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn('[OTT_VIDEO_MIRROR] failed', res.status, text.slice(0, 200));
      return { mirrored: false, reason: 'remote_error', status: res.status };
    }

    console.log('[OTT_VIDEO_MIRROR] synced', rel, '→', mirrorBase);
    return { mirrored: true, relativePath: rel };
  } catch (err) {
    console.warn('[OTT_VIDEO_MIRROR] error', err?.message || err);
    return { mirrored: false, reason: 'network_error', message: err?.message };
  }
}

/** Fetch OTT video bytes when the file is not on this server's disk. */
export async function fetchRemoteOttVideoBuffer(fileUrl) {
  const absolute = resolveOttVideoPublicUrl(fileUrl);
  if (!absolute || absolute === fileUrl) {
    const raw = String(fileUrl || '').trim();
    if (!raw.startsWith('http://') && !raw.startsWith('https://')) return null;
  }
  const url =
    absolute.startsWith('http://') || absolute.startsWith('https://')
      ? absolute
      : null;
  const pathname = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return '';
    }
  })();
  const looksLikeVideo =
    isOttVideoUploadPath(url) ||
    OTT_VIDEO_EXT.has(path.extname(pathname)) ||
    pathname.includes('/content/');
  if (!url || !looksLikeVideo) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    // Our Spaces files are private; the server reads them through a signed link.
    const res = await fetch(signSpacesUrl(url), { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    const ext = path.extname(new URL(url).pathname).toLowerCase();
    const upstreamType =
      ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
    return { buffer, upstreamType };
  } catch {
    return null;
  }
}

export async function readOttVideoBuffer(fileUrl) {
  const rel = uploadsRelativeFromFileUrl(fileUrl);
  if (rel) {
    const localPath = path.join(UPLOADS_ROOT, rel);
    try {
      const stat = await fs.stat(localPath);
      if (stat.isFile()) {
        const buffer = await fs.readFile(localPath);
        const ext = path.extname(localPath).toLowerCase();
        const upstreamType =
          ext === '.webm' ? 'video/webm' : ext === '.mov' ? 'video/quicktime' : 'video/mp4';
        return { buffer, upstreamType };
      }
    } catch {
      /* try remote */
    }
  }
  return fetchRemoteOttVideoBuffer(fileUrl);
}
