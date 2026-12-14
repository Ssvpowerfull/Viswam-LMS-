import { signSpacesUrl } from '../services/cloud-storage.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { isOttVideoUploadPath, resolveOttVideoPublicUrl } from '../services/ottVideoStorage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.join(__dirname, '..', 'uploads');

const UPLOAD_MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export function localPathFromFileUrl(fileUrl) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return null;
  let pathname = raw;
  try {
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      pathname = new URL(raw).pathname;
    }
  } catch {
    return null;
  }
  const idx = pathname.indexOf('/uploads/');
  if (idx === -1) return null;
  const rel = pathname.slice(idx + '/uploads/'.length);
  if (!rel || rel.includes('..')) return null;
  return path.join(UPLOADS_ROOT, rel);
}

async function probeRemoteContentLength(url) {
  const raw = String(url || '').trim();
  if (!raw.startsWith('http://') && !raw.startsWith('https://')) return 0;

  const parseLength = (res) => {
    const cl = res.headers.get('content-length');
    let n = cl ? parseInt(cl, 10) : 0;
    if (Number.isFinite(n) && n > 0) return n;
    const range = res.headers.get('content-range') || '';
    const match = range.match(/\/(\d+)\s*$/);
    if (match) {
      n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let res = await fetch(signSpacesUrl(raw), { method: 'HEAD', signal: controller.signal });
    clearTimeout(timer);
    const fromHead = parseLength(res);
    if (fromHead > 0) return fromHead;
    if (res.ok) return 0;

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 12_000);
    res = await fetch(signSpacesUrl(raw), {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: c2.signal,
    });
    clearTimeout(t2);
    if (res.ok || res.status === 206) {
      const fromRange = parseLength(res);
      if (fromRange > 0) return fromRange;
    }
  } catch {
    /* unreachable */
  }
  return 0;
}

/** True when a remote HTTP(S) URL responds (HEAD or short range GET). */
export async function remoteUrlAccessible(url) {
  const raw = String(url || '').trim();
  if (!raw.startsWith('http://') && !raw.startsWith('https://')) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(signSpacesUrl(raw), { method: 'HEAD', signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) return true;
    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 12_000);
    const res2 = await fetch(signSpacesUrl(raw), {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: c2.signal,
    });
    clearTimeout(t2);
    return res2.ok || res2.status === 206;
  } catch {
    return false;
  }
}

export async function resolveContentFileSizeBytes(fileUrl) {
  const localPath = localPathFromFileUrl(fileUrl);
  if (localPath) {
    try {
      const stat = await fs.stat(localPath);
      if (stat.isFile()) return stat.size;
    } catch {
      /* fall through */
    }
  }

  const candidates = [];
  const raw = String(fileUrl || '').trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    candidates.push(raw);
  } else if (isOttVideoUploadPath(raw)) {
    const shared = resolveOttVideoPublicUrl(raw);
    if (shared.startsWith('http://') || shared.startsWith('https://')) {
      candidates.push(shared);
    }
  }

  const seen = new Set();
  for (const url of candidates) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const n = await probeRemoteContentLength(url);
    if (n > 0) return n;
  }

  return 0;
}

/** Read a file from backend/uploads when url points at /uploads/... */
export async function readLocalUploadBuffer(fileUrl) {
  const localPath = localPathFromFileUrl(fileUrl);
  if (localPath) {
    try {
      const stat = await fs.stat(localPath);
      if (stat.isFile()) {
        const buffer = await fs.readFile(localPath);
        const ext = path.extname(localPath).toLowerCase();
        const upstreamType = UPLOAD_MIME[ext] || 'application/octet-stream';
        return { buffer, upstreamType };
      }
    } catch {
      /* fall through for OTT video remote fetch */
    }
  }

  if (isOttVideoUploadPath(fileUrl)) {
    const { readOttVideoBuffer } = await import('../services/ottVideoStorage.js');
    return readOttVideoBuffer(fileUrl);
  }

  return null;
}

/** Fill missing `size` on content rows; optionally persist to MongoDB. */
export async function enrichContentsWithFileSize(
  rows,
  { persist = true, probeRemote = true } = {},
) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;

  const Content = (await import('../models/Content.js')).default;

  return Promise.all(
    rows.map(async (row) => {
      const existing = Number(row.size) || 0;
      if (existing > 0) {
        return { ...row, size: existing, fileSizeBytes: existing };
      }

      // List/catalog endpoints must not HEAD every CDN URL (minutes of latency).
      if (!probeRemote) {
        const localOnly = localPathFromFileUrl(row.fileUrl);
        if (localOnly) {
          try {
            const stat = await fs.stat(localOnly);
            if (stat.isFile() && stat.size > 0) {
              const size = stat.size;
              if (persist && row._id) {
                Content.findByIdAndUpdate(row._id, { $set: { size } }).catch(() => {});
              }
              return { ...row, size, fileSizeBytes: size };
            }
          } catch {
            /* skip */
          }
        }
        return { ...row, size: 0, fileSizeBytes: 0 };
      }

      const probed = await resolveContentFileSizeBytes(row.fileUrl);
      if (probed > 0) {
        if (persist && row._id) {
          Content.findByIdAndUpdate(row._id, { $set: { size: probed } }).catch(() => {});
        }
        return { ...row, size: probed, fileSizeBytes: probed };
      }

      return { ...row, size: 0, fileSizeBytes: 0 };
    }),
  );
}
