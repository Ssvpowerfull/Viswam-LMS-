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
} from '../services/ottService.js';

const router = express.Router();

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
