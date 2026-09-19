import { Router } from 'express';
import { verifyToken, verifySuperAdmin } from '../middleware/auth.js';
import { requireSuperAdminModule } from '../utils/superAdminModules.js';
import {
  platformIntelligenceReadLimiter,
  platformHeartbeatLimiter,
  postPresenceHeartbeat,
  postPlaybackHeartbeat,
  getPlatformIntelligenceSnapshot,
  getPlatformIntelligenceUsers,
  getPlatformIntelligencePresence,
  getPlatformIntelligencePlayback,
  getPlatformIntelligenceTraffic,
  getPlatformIntelligenceEngagement,
  getPlatformIntelligenceReliability,
  getPlatformIntelligenceCapacity,
  getPlatformIntelligenceInstitutions,
  getPlatformIntelligenceFull,
  getOnlineNowDebug,
} from '../controllers/platformIntelligenceController.js';

const router = Router();

/** Authenticated heartbeats — all roles */
router.post('/presence/heartbeat', verifyToken, platformHeartbeatLimiter, postPresenceHeartbeat);
router.post('/playback/heartbeat', verifyToken, platformHeartbeatLimiter, postPlaybackHeartbeat);

/** Super Admin Platform Intelligence APIs */
const sa = [verifyToken, verifySuperAdmin, requireSuperAdminModule('analytics'), platformIntelligenceReadLimiter];

router.get('/super-admin/platform-intelligence', ...sa, getPlatformIntelligenceFull);
router.get('/super-admin/platform-intelligence/snapshot', ...sa, getPlatformIntelligenceSnapshot);
router.get('/super-admin/platform-intelligence/users', ...sa, getPlatformIntelligenceUsers);
router.get('/super-admin/platform-intelligence/presence', ...sa, getPlatformIntelligencePresence);
router.get('/super-admin/platform-intelligence/playback', ...sa, getPlatformIntelligencePlayback);
router.get('/super-admin/platform-intelligence/traffic', ...sa, getPlatformIntelligenceTraffic);
router.get('/super-admin/platform-intelligence/engagement', ...sa, getPlatformIntelligenceEngagement);
router.get('/super-admin/platform-intelligence/reliability', ...sa, getPlatformIntelligenceReliability);
router.get('/super-admin/platform-intelligence/capacity', ...sa, getPlatformIntelligenceCapacity);
router.get('/super-admin/platform-intelligence/institutions', ...sa, getPlatformIntelligenceInstitutions);
router.get('/super-admin/platform-intelligence/online', ...sa, getOnlineNowDebug);

export default router;
