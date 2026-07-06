import express from 'express';
import { getReleaseCheck } from '../controllers/appReleaseController.js';

const router = express.Router();

/** Public — mobile/desktop apps call this on launch (no auth). */
router.get('/release-check', getReleaseCheck);

export default router;
