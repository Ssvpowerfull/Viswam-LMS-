import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  confirmTeacherDownload,
  getQuotaStatusForTeacher,
  listTeacherDownloads,
  loadTeacherOttCatalog,
  requestTeacherDownload,
} from '../services/ottDownloadService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function getTeacherOttQuotaHandler(req, res) {
  try {
    const data = await getQuotaStatusForTeacher(req.teacherId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load quota' });
  }
}

export async function getTeacherOttCatalogHandler(req, res) {
  try {
    const data = await loadTeacherOttCatalog(req.teacherId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load OTT catalog' });
  }
}

export async function getTeacherOttDownloadsHandler(req, res) {
  try {
    const rows = await listTeacherDownloads(req.teacherId);
    res.json({
      success: true,
      data: rows.map((r) => ({ ...r, contentId: String(r.contentId) })),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load downloads' });
  }
}

export async function requestTeacherOttDownloadHandler(req, res) {
  try {
    const { contentId } = req.body;
    const data = await requestTeacherDownload(req.teacherId, contentId);
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      data: err.data,
    });
  }
}

export async function confirmTeacherOttDownloadHandler(req, res) {
  try {
    const { contentId, bytes } = req.body;
    const result = await confirmTeacherDownload(req.teacherId, contentId, bytes);
    const quota = await getQuotaStatusForTeacher(req.teacherId);
    res.json({ success: true, data: { ...result, quota } });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      data: err.data,
    });
  }
}

export async function serveTeacherOttDownloadHandler(req, res) {
  try {
    const { serveTeacherOttDownload } = await import('../services/ottDownloadServeService.js');
    await serveTeacherOttDownload(req.teacherId, req.params.contentId, res);
  } catch (err) {
    if (res.headersSent) return;
    console.error('serveTeacherOttDownload:', err);
    const status = err.status || 500;
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to download video',
      code: err.code,
    });
  }
}

/** Desktop app (.exe) download info for teacher/admin portals. */
export async function getDesktopAppDownloadHandler(_req, res) {
  const envUrl = process.env.DESKTOP_APP_DOWNLOAD_URL?.trim();
  const localCandidates = [
    path.join(__dirname, '../public/downloads/VISWAM-LMS-desktop.exe'),
    path.join(__dirname, '../public/downloads/VISWAM-LMS-1.0.0-x64.exe'),
  ];
  let downloadUrl = envUrl || '';
  let available = Boolean(envUrl);

  if (!available) {
    for (const filePath of localCandidates) {
      if (fs.existsSync(filePath)) {
        const name = path.basename(filePath);
        downloadUrl = `/downloads/${name}`;
        available = true;
        break;
      }
    }
  }

  res.json({
    success: true,
    data: {
      available,
      downloadUrl,
      fileName: 'VISWAM-LMS-desktop.exe',
      description:
        'Install the VISWAM LMS desktop app on Windows to browse OTT content and save videos for offline viewing.',
    },
  });
}
