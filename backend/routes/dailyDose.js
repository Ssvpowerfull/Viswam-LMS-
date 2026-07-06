import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import { getTodayDailyDoseHandler } from '../controllers/dailyDoseController.js';

const router = express.Router();

router.use(verifyToken);

/** Read today's dose for any signed-in school role. */
router.get('/today', getTodayDailyDoseHandler);

export default router;
