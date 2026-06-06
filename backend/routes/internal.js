import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.join(__dirname, '..', 'uploads');

const mirrorUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 * 1024 },
});

function mirrorAuth(req, res, next) {
  const expected = String(process.env.OTT_VIDEO_MIRROR_SECRET || '').trim();
  const got = String(req.headers['x-ott-video-mirror-secret'] || '').trim();
  if (!expected || got !== expected) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  next();
}

/** Receive OTT video files from local dev — keeps production in sync with MongoDB paths. */
router.post('/ott-video-mirror', mirrorAuth, mirrorUpload.single('file'), async (req, res) => {
  try {
    const rel = String(req.body?.relativePath || '').trim().replace(/\\/g, '/');
    if (!/^content\/[a-zA-Z0-9._-]+$/.test(rel)) {
      return res.status(400).json({ success: false, message: 'Invalid relativePath' });
    }
    if (!req.file?.buffer?.length) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }

    const dest = path.join(UPLOADS_ROOT, rel);
    const dir = path.dirname(dest);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    await fs.promises.writeFile(dest, req.file.buffer);

    console.log('[OTT_VIDEO_MIRROR] received', rel, `(${req.file.buffer.length} bytes)`);
    res.json({ success: true, relativePath: rel, bytes: req.file.buffer.length });
  } catch (err) {
    console.error('[OTT_VIDEO_MIRROR] save error', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to save mirrored video' });
  }
});

export default router;
