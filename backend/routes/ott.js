import express from 'express';
import {
  getProgressMap,
  upsertWatchProgress,
  getContinueWatching,
  getWatchlistIds,
  toggleWatchlist,
  getStudentOttAnalytics,
  getSchoolOttAnalytics,
  getPlatformOttAnalytics,
  getSchoolsOttUsageAnalytics,
  getSchoolOttUsageDetail,
} from '../services/ottService.js';
import {
  listStudentDownloads,
  requestDownload,
  confirmDownload,
  getQuotaStatusForStudent,
} from '../services/ottDownloadService.js';
import {
  requestStudentOttStreamHandler,
  confirmStudentOttStreamStartHandler,
} from '../controllers/ottStreamController.js';
import { authorizeStudentOttCastHandler } from '../controllers/ottCastController.js';
import { getStudentOttUsageHandler } from '../controllers/ottUsageController.js';
import User from '../models/User.js';

import { noStoreJson } from '../middleware/noCache.js';

const router = express.Router();
router.use(noStoreJson);

/** GET /api/student/ott/progress */
router.get('/progress', async (req, res) => {
  try {
    const data = await getProgressMap(req.userId);
    res.json({ success: true, data });
  } catch (err) {
    console.error('OTT progress get:', err);
    res.status(500).json({ success: false, message: 'Failed to load watch progress' });
  }
});

/** POST /api/student/ott/progress */
router.post('/progress', async (req, res) => {
  try {
    const result = await upsertWatchProgress(req.userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('OTT progress save:', err);
    res.status(400).json({ success: false, message: err.message || 'Failed to save progress' });
  }
});

/** GET /api/student/ott/continue-watching */
router.get('/continue-watching', async (req, res) => {
  try {
    const ids = await getContinueWatching(req.userId);
    res.json({ success: true, data: ids });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load continue watching' });
  }
});

/** GET /api/student/ott/watchlist */
router.get('/watchlist', async (req, res) => {
  try {
    const ids = await getWatchlistIds(req.userId);
    res.json({ success: true, data: ids });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load watchlist' });
  }
});

/** POST /api/student/ott/watchlist/toggle */
router.post('/watchlist/toggle', async (req, res) => {
  try {
    const { contentId } = req.body;
    const result = await toggleWatchlist(req.userId, contentId);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to update watchlist' });
  }
});

/** GET /api/student/ott/downloads — locked offline library */
router.get('/downloads', async (req, res) => {
  try {
    const rows = await listStudentDownloads(req.userId);
    const data = rows.map((r) => ({
      ...r,
      contentId: String(r.contentId),
    }));
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load downloads' });
  }
});

/** GET /api/student/ott/quota — monthly GB remaining */
router.get('/quota', async (req, res) => {
  try {
    const student = await User.findById(req.userId).lean();
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
    const data = await getQuotaStatusForStudent(student);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load quota' });
  }
});

/** POST /api/student/ott/downloads/request — start download (returns URL + size) */
router.post('/downloads/request', async (req, res) => {
  try {
    const { contentId } = req.body;
    const data = await requestDownload(req.userId, contentId);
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
});

/** GET /api/student/ott/downloads/serve/:contentId — authenticated file stream for offline save */
router.get('/downloads/serve/:contentId', async (req, res) => {
  try {
    const { serveStudentOttDownload } = await import('../services/ottDownloadServeService.js');
    await serveStudentOttDownload(req.userId, req.params.contentId, res);
  } catch (err) {
    if (res.headersSent) return;
    const status = err.status || 500;
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to download video',
      code: err.code,
    });
  }
});

/** POST /api/student/ott/cast/authorize — school casting permission for this account and video */
router.post('/cast/authorize', authorizeStudentOttCastHandler);

/** POST /api/student/ott/stream/request — Bunny Stream playback URL (no view increment) */
router.post('/stream/request', requestStudentOttStreamHandler);

/** POST /api/student/ott/stream/refresh — new signed link for a view already started (no view check or increment) */
router.post('/stream/refresh', requestStudentOttStreamHandler);

/** POST /api/student/ott/stream/start — increment view count when playback starts */
router.post('/stream/start', confirmStudentOttStreamStartHandler);

/** POST /api/student/ott/downloads/confirm — record locked download after file saved on device */
router.post('/downloads/confirm', async (req, res) => {
  try {
    const { contentId, bytes } = req.body;
    const result = await confirmDownload(req.userId, contentId, bytes);
    const student = await User.findById(req.userId);
    const quota = student ? await getQuotaStatusForStudent(student) : null;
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
});

/** GET /api/student/ott/usage — per-video downloads + stream view counts */
router.get('/usage', getStudentOttUsageHandler);

/** GET /api/student/ott/analytics — student dashboard */
router.get('/analytics', async (req, res) => {
  try {
    const data = await getStudentOttAnalytics(req.userId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load OTT analytics' });
  }
});

export default router;

export async function adminOttAnalyticsHandler(req, res) {
  try {
    const User = (await import('../models/User.js')).default;
    const admin = await User.findById(req.adminId).select('schoolId').lean();
    const schoolId = admin?.schoolId;
    if (!schoolId) {
      return res.json({
        success: true,
        data: {
          activeStudents: 0,
          totalStudents: 0,
          totalWatchMinutes: 0,
          videosCompleted: 0,
          engagementRate: 0,
          topLearners: [],
        },
      });
    }
    const data = await getSchoolOttAnalytics(schoolId);
    res.json({ success: true, data });
  } catch (err) {
    console.error('Admin OTT analytics:', err);
    res.status(500).json({ success: false, message: 'Failed to load OTT analytics' });
  }
}

export async function superAdminOttAnalyticsHandler(req, res) {
  try {
    const data = await getPlatformOttAnalytics();
    res.json({ success: true, data });
  } catch (err) {
    console.error('Super admin OTT analytics:', err);
    res.status(500).json({ success: false, message: 'Failed to load platform OTT analytics' });
  }
}

export async function superAdminSchoolsOttUsageHandler(req, res) {
  try {
    const data = await getSchoolsOttUsageAnalytics({ monthKey: req.query.monthKey });
    res.json({ success: true, data });
  } catch (err) {
    console.error('Super admin schools OTT usage:', err);
    res.status(500).json({ success: false, message: 'Failed to load school OTT usage analytics' });
  }
}

export async function superAdminSchoolOttUsageDetailHandler(req, res) {
  try {
    const data = await getSchoolOttUsageDetail(req.params.schoolId, { monthKey: req.query.monthKey });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    console.error('Super admin school OTT usage detail:', err);
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to load school OTT usage detail',
    });
  }
}

export async function superAdminSchoolUsersOttUsageHandler(req, res) {
  try {
    const { getSchoolUsersOttUsageBySchoolId } = await import('../services/ottUsageService.js');
    const data = await getSchoolUsersOttUsageBySchoolId(req.params.schoolId, {
      monthKey: req.query.monthKey,
    });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    console.error('Super admin school users OTT usage:', err);
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to load user download usage',
    });
  }
}

export async function superAdminSchoolOttWatchLogHandler(req, res) {
  try {
    const { getSchoolUsersOttWatchLog } = await import('../services/ottUsageService.js');
    const data = await getSchoolUsersOttWatchLog(req.params.schoolId, {
      monthKey: req.query.monthKey,
    });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    console.error('Super admin school OTT watch log:', err);
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to load school OTT watch log',
    });
  }
}

export async function superAdminInactiveOttUsersHandler(req, res) {
  try {
    const { getInactiveOttUsers } = await import('../services/ottService.js');
    const raw = Number(req.query.days);
    const inactiveDays = raw === 15 ? 15 : 7;
    const data = await getInactiveOttUsers({
      inactiveDays,
      schoolId: req.query.schoolId,
    });
    res.json({ success: true, data });
  } catch (err) {
    console.error('Super admin inactive OTT users:', err);
    res.status(500).json({ success: false, message: 'Failed to load inactive users report' });
  }
}
