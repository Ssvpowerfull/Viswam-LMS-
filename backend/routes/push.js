import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import {
  registerPushDevice,
  unregisterPushDevice,
} from '../services/pushNotificationService.js';

const router = express.Router();

router.use(verifyToken);

/** POST /api/push/register — body: { expoPushToken, platform?, appVersion? } */
router.post('/register', async (req, res) => {
  try {
    const role = req.user?.role;
    const userId = req.userId;
    if (!userId || !role) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    if (!['student', 'teacher', 'admin', 'super-admin'].includes(role)) {
      return res.status(403).json({ success: false, message: 'Push not available for this role' });
    }

    const doc = await registerPushDevice({
      userId,
      role,
      expoPushToken: req.body?.expoPushToken,
      platform: req.body?.platform,
      appVersion: req.body?.appVersion,
    });

    res.json({
      success: true,
      data: { id: doc._id, expoPushToken: doc.expoPushToken },
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err?.message || 'Could not register push token',
    });
  }
});

/** DELETE /api/push/unregister — body: { expoPushToken? } (omit to clear all devices for user) */
router.delete('/unregister', async (req, res) => {
  try {
    await unregisterPushDevice({
      userId: req.userId,
      expoPushToken: req.body?.expoPushToken || req.query?.expoPushToken,
    });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err?.message || 'Could not unregister push token',
    });
  }
});

export default router;
