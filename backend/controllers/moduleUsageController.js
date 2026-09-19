import {
  endModuleUsageSession,
  getUserModuleUsageRange,
  getUserModuleUsageToday,
  heartbeatModuleUsageSession,
  startModuleUsageSession,
} from '../services/moduleUsageService.js';
import { LMS_MODULES } from '../constants/moduleRegistry.js';
import { MODULE_USAGE_CLIENT_CONFIG } from '../constants/moduleUsage.js';

function fail(res, err, fallbackMessage) {
  const status = Number(err?.statusCode) || 500;
  if (status >= 500) console.error('[module-usage]', err);
  return res.status(status).json({
    success: false,
    message: err?.message || fallbackMessage,
    ...(err?.code ? { code: err.code } : {}),
  });
}

/** POST /api/module-usage/start */
export async function startModuleUsageHandler(req, res) {
  try {
    const data = await startModuleUsageSession({
      userId: req.userId,
      moduleId: req.body?.moduleId,
      clientId: req.body?.clientId,
      clientPlatform: req.body?.clientPlatform,
      tabId: req.body?.tabId,
      idempotencyKey: req.body?.idempotencyKey,
      timezone: req.body?.timezone,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not start module usage tracking');
  }
}

/** POST /api/module-usage/heartbeat */
export async function heartbeatModuleUsageHandler(req, res) {
  try {
    const data = await heartbeatModuleUsageSession({
      userId: req.userId,
      sessionId: req.body?.sessionId,
      tabId: req.body?.tabId,
      seq: req.body?.seq,
      active: req.body?.active !== false,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not record module usage heartbeat');
  }
}

/** POST /api/module-usage/end — also served via sendBeacon on unload. */
export async function endModuleUsageHandler(req, res) {
  try {
    const data = await endModuleUsageSession({
      userId: req.userId,
      sessionId: req.body?.sessionId,
      tabId: req.body?.tabId,
      endReason: req.body?.endReason,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not end module usage tracking');
  }
}

/** GET /api/module-usage/today */
export async function getMyModuleUsageTodayHandler(req, res) {
  try {
    const data = await getUserModuleUsageToday({
      userId: req.userId,
      timezone: req.query?.timezone,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not load today module usage');
  }
}

/** GET /api/module-usage/range?from=&to= */
export async function getMyModuleUsageRangeHandler(req, res) {
  try {
    const data = await getUserModuleUsageRange({
      userId: req.userId,
      from: req.query?.from,
      to: req.query?.to,
      timezone: req.query?.timezone,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not load module usage range');
  }
}

/** GET /api/module-usage/grouped-by-module?from=&to= — same shape, module-sorted. */
export async function getMyModuleUsageGroupedHandler(req, res) {
  try {
    const data = await getUserModuleUsageRange({
      userId: req.userId,
      from: req.query?.from,
      to: req.query?.to,
      timezone: req.query?.timezone,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return fail(res, err, 'Could not load grouped module usage');
  }
}

/** GET /api/module-usage/registry — module ids the backend will accept. */
export async function getModuleUsageRegistryHandler(req, res) {
  return res.json({
    success: true,
    data: {
      modules: LMS_MODULES.map((m) => ({ moduleId: m.id, moduleName: m.name })),
      ...MODULE_USAGE_CLIENT_CONFIG,
    },
  });
}
