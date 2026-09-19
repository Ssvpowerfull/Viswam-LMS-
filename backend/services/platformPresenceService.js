import PlatformPresenceSession from '../models/PlatformPresenceSession.js';
import PlatformConcurrencySnapshot from '../models/PlatformConcurrencySnapshot.js';
import User from '../models/User.js';
import { redisSetPresence } from './platformRedis.js';
import { istDayStart } from './platformTime.js';

export const PRESENCE_ONLINE_WINDOW_MS = 90 * 1000;
export const PRESENCE_HEARTBEAT_INTERVAL_SEC = 30;

const CLIENT_TYPES = new Set(['web', 'mobile', 'tv', 'desktop', 'unknown']);
const ACTIVITY_TYPES = new Set(['browsing', 'examination', 'download', 'playback', 'other']);
const ROLES = new Set(['student', 'teacher', 'admin', 'super-admin']);

function onlineSince(now = new Date()) {
  return new Date(now.getTime() - PRESENCE_ONLINE_WINDOW_MS);
}

function normalizeClientType(v) {
  const t = String(v || 'unknown').toLowerCase();
  return CLIENT_TYPES.has(t) ? t : 'unknown';
}

function normalizeActivity(v) {
  const t = String(v || 'browsing').toLowerCase();
  return ACTIVITY_TYPES.has(t) ? t : 'other';
}

/**
 * Upsert authenticated presence. sessionId must be stable per device/app install
 * (not per browser tab). Multiple devices = multiple sessions for one user.
 */
export async function upsertPresenceHeartbeat({
  userId,
  role,
  institutionId = null,
  sessionId,
  clientType = 'unknown',
  activityType = 'browsing',
}) {
  if (!userId || !sessionId || String(sessionId).length > 128) {
    const err = new Error('userId and sessionId (max 128) are required');
    err.status = 400;
    throw err;
  }
  const safeRole = ROLES.has(role) ? role : 'student';
  const now = new Date();
  const doc = await PlatformPresenceSession.findOneAndUpdate(
    { userId, sessionId: String(sessionId).trim() },
    {
      $set: {
        role: safeRole,
        institutionId: institutionId || null,
        clientType: normalizeClientType(clientType),
        activityType: normalizeActivity(activityType),
        lastSeenAt: now,
      },
      $setOnInsert: { userId, sessionId: String(sessionId).trim() },
    },
    { upsert: true, new: true },
  );
  await redisSetPresence(String(userId), String(sessionId), 90);
  return doc;
}

export async function resolveInstitutionIdForUser(userId) {
  const user = await User.findById(userId).select('schoolId assignedAdmin role').lean();
  if (!user) return null;
  if (user.schoolId) return user.schoolId;
  if (user.role === 'admin') return null;
  return user.assignedAdmin || null;
}

async function recordConcurrencySnapshot(stats) {
  const bucket = new Date(Math.floor(Date.now() / 60000) * 60000);
  await PlatformConcurrencySnapshot.findOneAndUpdate(
    { bucketStart: bucket },
    {
      $max: {
        onlineUsers: stats.onlineUsers,
        activeSessions: stats.activeSessions,
        concurrentViewers: stats.concurrentViewers ?? 0,
        playbackSessions: stats.playbackSessions ?? 0,
      },
      $setOnInsert: { bucketStart: bucket },
    },
    { upsert: true },
  );
}

export async function getOnlinePresenceSummary({ institutionId } = {}) {
  const since = onlineSince();
  const match = { lastSeenAt: { $gte: since } };
  if (institutionId) match.institutionId = institutionId;

  const rows = await PlatformPresenceSession.find(match)
    .select('userId role clientType activityType institutionId sessionId lastSeenAt')
    .lean();

  const uniqueUsers = new Set(rows.map((r) => String(r.userId)));
  const byRole = { student: 0, teacher: 0, admin: 0, 'super-admin': 0 };
  const byClient = { web: 0, mobile: 0, tv: 0, desktop: 0, unknown: 0 };
  const byActivity = { browsing: 0, examination: 0, download: 0, playback: 0, other: 0 };
  const byInstitutionMap = new Map();
  const usersByRole = {
    student: new Set(),
    teacher: new Set(),
    admin: new Set(),
    'super-admin': new Set(),
  };
  const usersByClient = {
    web: new Set(),
    mobile: new Set(),
    tv: new Set(),
    desktop: new Set(),
    unknown: new Set(),
  };
  const usersByActivity = {
    browsing: new Set(),
    examination: new Set(),
    download: new Set(),
    playback: new Set(),
    other: new Set(),
  };

  for (const r of rows) {
    const uid = String(r.userId);
    byRole[r.role] = (byRole[r.role] || 0) + 1;
    byClient[r.clientType] = (byClient[r.clientType] || 0) + 1;
    byActivity[r.activityType] = (byActivity[r.activityType] || 0) + 1;
    usersByRole[r.role]?.add(uid);
    usersByClient[r.clientType]?.add(uid);
    usersByActivity[r.activityType]?.add(uid);
    const iid = r.institutionId ? String(r.institutionId) : 'none';
    if (!byInstitutionMap.has(iid)) {
      byInstitutionMap.set(iid, { institutionId: r.institutionId, sessions: 0, users: new Set() });
    }
    const entry = byInstitutionMap.get(iid);
    entry.sessions += 1;
    entry.users.add(uid);
  }

  const summary = {
    windowSeconds: 90,
    onlineUsers: uniqueUsers.size,
    activeSessions: rows.length,
    onlineByRoleUnique: {
      students: usersByRole.student.size,
      teachers: usersByRole.teacher.size,
      administrators: usersByRole.admin.size + usersByRole['super-admin'].size,
      schoolAdministrators: usersByRole.admin.size,
      platformAdministrators: usersByRole['super-admin'].size,
    },
    onlineSessionsByRole: byRole,
    onlineUsersByClient: Object.fromEntries(
      Object.entries(usersByClient).map(([k, set]) => [k, set.size]),
    ),
    onlineSessionsByClient: byClient,
    browsingUsers: usersByActivity.browsing.size,
    examinationUsers: usersByActivity.examination.size,
    downloadUsers: usersByActivity.download.size,
    playbackUsers: usersByActivity.playback.size,
    byInstitution: [...byInstitutionMap.values()]
      .map((e) => ({
        institutionId: e.institutionId,
        onlineUsers: e.users.size,
        activeSessions: e.sessions,
      }))
      .sort((a, b) => b.onlineUsers - a.onlineUsers),
    asOf: new Date().toISOString(),
  };

  await recordConcurrencySnapshot({
    onlineUsers: summary.onlineUsers,
    activeSessions: summary.activeSessions,
  }).catch(() => {});

  return summary;
}

export async function getTodayPeakConcurrency() {
  const start = istDayStart();
  const rows = await PlatformConcurrencySnapshot.find({ bucketStart: { $gte: start } })
    .sort({ onlineUsers: -1 })
    .limit(1)
    .lean();
  if (!rows.length) {
    return { peakOnlineUsers: 0, peakTime: null, source: 'no_snapshots_yet' };
  }
  return {
    peakOnlineUsers: rows[0].onlineUsers,
    peakTime: rows[0].bucketStart,
    source: 'PlatformConcurrencySnapshot',
  };
}

export async function getConcurrencyTrendByMinute({ hours = 6 } = {}) {
  const since = new Date(Date.now() - Math.min(24, Math.max(1, hours)) * 3600 * 1000);
  const rows = await PlatformConcurrencySnapshot.find({ bucketStart: { $gte: since } })
    .sort({ bucketStart: 1 })
    .select('bucketStart onlineUsers activeSessions concurrentViewers')
    .lean();
  return rows.map((r) => ({
    minute: r.bucketStart,
    onlineUsers: r.onlineUsers,
    activeSessions: r.activeSessions,
    concurrentViewers: r.concurrentViewers,
  }));
}
