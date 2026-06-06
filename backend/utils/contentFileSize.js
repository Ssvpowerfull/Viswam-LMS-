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

  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
      clearTimeout(timer);
      const cl = res.headers.get('content-length');
      const n = cl ? parseInt(cl, 10) : 0;
      if (Number.isFinite(n) && n > 0) return n;
    } catch {
      /* try next */
    }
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
export async function enrichContentsWithFileSize(rows, { persist = true } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;

  const Content = (await import('../models/Content.js')).default;

  return Promise.all(
    rows.map(async (row) => {
      const existing = Number(row.size) || 0;
      if (existing > 0) {
        return { ...row, size: existing, fileSizeBytes: existing };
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
