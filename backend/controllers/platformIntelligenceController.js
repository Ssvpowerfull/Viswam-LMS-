import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import PlatformAnalyticsAudit from '../models/PlatformAnalyticsAudit.js';
import {
  upsertPresenceHeartbeat,
  resolveInstitutionIdForUser,
  getOnlinePresenceSummary,
  PRESENCE_HEARTBEAT_INTERVAL_SEC,
  PRESENCE_ONLINE_WINDOW_MS,
} from '../services/platformPresenceService.js';
import {
  upsertPlaybackHeartbeat,
  getConcurrentViewersSummary,
  PLAYBACK_HEARTBEAT_INTERVAL_SEC,
  PLAYBACK_ACTIVE_WINDOW_MS,
} from '../services/platformPlaybackService.js';
import {
  getExecutiveSnapshot,
  getUserMetrics,
  getLivePresenceBlock,
  getLivePlaybackBlock,
  getTrafficBlock,
  getOttEngagementBlock,
  getReliabilityBlock,
  getCapacityBlock,
  getInstitutionAnalytics,
  buildPlatformIntelligenceReport,
} from '../services/platformIntelligenceService.js';
import { parseDateRange } from '../services/platformTime.js';

function hashIp(req) {
  const raw = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  if (!raw) return '';
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

async function audit(req, action, extra = '') {
  try {
    await PlatformAnalyticsAudit.create({
      actorUserId: req.userId || req.user?.userId || req.user?.id,
      action,
      path: req.originalUrl || req.path || '',
      querySummary: extra || JSON.stringify(req.query || {}).slice(0, 400),
      ipHash: hashIp(req),
    });
  } catch {
    /* never block analytics on audit failure */
  }
}

export const platformIntelligenceReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many analytics requests. Try again shortly.' },
});

export const platformHeartbeatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Heartbeat rate limit exceeded.' },
});

export async function postPresenceHeartbeat(req, res) {
  try {
    const userId = req.userId || req.user?.userId || req.user?.id;
    const role = req.user?.role;
    const { sessionId, clientType, activityType, institutionId } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ success: false, message: 'sessionId is required' });
    }
    let inst = institutionId || null;
    if (!inst) inst = await resolveInstitutionIdForUser(userId);
    const doc = await upsertPresenceHeartbeat({
      userId,
      role,
      institutionId: inst,
      sessionId,
      clientType,
      activityType,
    });
    res.json({
      success: true,
      data: {
        lastSeenAt: doc.lastSeenAt,
        recommendedIntervalSeconds: PRESENCE_HEARTBEAT_INTERVAL_SEC,
        onlineWindowSeconds: PRESENCE_ONLINE_WINDOW_MS / 1000,
      },
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ success: false, message: error.message || 'Presence heartbeat failed' });
  }
}

export async function postPlaybackHeartbeat(req, res) {
  try {
    const userId = req.userId || req.user?.userId || req.user?.id;
    const {
      sessionId,
      contentId,
      clientType,
      status,
      positionSeconds,
      institutionId,
    } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ success: false, message: 'sessionId is required' });
    }
    let inst = institutionId || null;
    if (!inst) inst = await resolveInstitutionIdForUser(userId);
    const doc = await upsertPlaybackHeartbeat({
      userId,
      institutionId: inst,
      contentId: contentId || null,
      sessionId,
      clientType,
      status,
      positionSeconds,
    });
    res.json({
      success: true,
      data: {
        status: doc.status,
        lastSeenAt: doc.lastSeenAt,
        recommendedIntervalSeconds: PLAYBACK_HEARTBEAT_INTERVAL_SEC,
        activeWindowSeconds: PLAYBACK_ACTIVE_WINDOW_MS / 1000,
      },
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ success: false, message: error.message || 'Playback heartbeat failed' });
  }
}

export async function getPlatformIntelligenceSnapshot(req, res) {
  try {
    await audit(req, 'platform_intelligence.snapshot');
    const data = await getExecutiveSnapshot();
    res.json({ success: true, data });
  } catch (error) {
    console.error('Platform intelligence snapshot error');
    res.status(500).json({ success: false, message: 'Failed to load snapshot' });
  }
}

export async function getPlatformIntelligenceUsers(req, res) {
  try {
    await audit(req, 'platform_intelligence.users');
    const data = await getUserMetrics();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load user metrics' });
  }
}

export async function getPlatformIntelligencePresence(req, res) {
  try {
    await audit(req, 'platform_intelligence.presence');
    const data = await getLivePresenceBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load presence' });
  }
}

export async function getPlatformIntelligencePlayback(req, res) {
  try {
    await audit(req, 'platform_intelligence.playback');
    const data = await getLivePlaybackBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load playback' });
  }
}

export async function getPlatformIntelligenceTraffic(req, res) {
  try {
    await audit(req, 'platform_intelligence.traffic');
    const data = await getTrafficBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load traffic' });
  }
}

export async function getPlatformIntelligenceEngagement(req, res) {
  try {
    await audit(req, 'platform_intelligence.engagement');
    const data = await getOttEngagementBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load engagement' });
  }
}

export async function getPlatformIntelligenceReliability(req, res) {
  try {
    await audit(req, 'platform_intelligence.reliability');
    const data = await getReliabilityBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load reliability' });
  }
}

export async function getPlatformIntelligenceCapacity(req, res) {
  try {
    await audit(req, 'platform_intelligence.capacity');
    const data = await getCapacityBlock();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load capacity' });
  }
}

export async function getPlatformIntelligenceInstitutions(req, res) {
  try {
    await audit(req, 'platform_intelligence.institutions');
    const data = await getInstitutionAnalytics({
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load institutions' });
  }
}

export async function getPlatformIntelligenceFull(req, res) {
  try {
    parseDateRange({ period: req.query.period, from: req.query.from, to: req.query.to });
    await audit(req, 'platform_intelligence.full');
    const data = await buildPlatformIntelligenceReport({ period: req.query.period });
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to build report',
    });
  }
}

export async function getOnlineNowDebug(req, res) {
  try {
    await audit(req, 'platform_intelligence.online_raw');
    const [presence, viewers] = await Promise.all([
      getOnlinePresenceSummary(),
      getConcurrentViewersSummary(),
    ]);
    res.json({ success: true, data: { presence, viewers } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed' });
  }
}
