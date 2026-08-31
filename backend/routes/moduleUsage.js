import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import { noStoreJson } from '../middleware/noCache.js';
import {
  endModuleUsageHandler,
  getModuleUsageRegistryHandler,
  getMyModuleUsageGroupedHandler,
  getMyModuleUsageRangeHandler,
  getMyModuleUsageTodayHandler,
  heartbeatModuleUsageHandler,
  startModuleUsageHandler,
} from '../controllers/moduleUsageController.js';

const router = express.Router();

/**
 * `navigator.sendBeacon` cannot set request headers, so the unload path may
 * carry its bearer token in the JSON body instead. The token is still verified
 * by `verifyToken` — only the transport differs, identity is never trusted
 * from the body.
 */
function acceptBeaconToken(req, _res, next) {
  if (!req.header('Authorization') && typeof req.body?.token === 'string' && req.body.token) {
    req.headers.authorization = `Bearer ${req.body.token}`;
  }
  next();
}

/**
 * Module-wise active usage tracking.
 *
 * Every route is JWT-protected: identity and school scope come from the token
 * (`req.userId`), never from the request body. `verifyToken` also rejects
 * superseded logins, so a signed-out tab stops accruing time immediately.
 */
router.use(acceptBeaconToken);
router.use(verifyToken);

router.get('/registry', noStoreJson, getModuleUsageRegistryHandler);
router.post('/start', noStoreJson, startModuleUsageHandler);
router.post('/heartbeat', noStoreJson, heartbeatModuleUsageHandler);
router.post('/end', noStoreJson, endModuleUsageHandler);
router.get('/today', noStoreJson, getMyModuleUsageTodayHandler);
router.get('/range', noStoreJson, getMyModuleUsageRangeHandler);
router.get('/grouped-by-module', noStoreJson, getMyModuleUsageGroupedHandler);

export default router;
