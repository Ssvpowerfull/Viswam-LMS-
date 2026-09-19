import PlatformPlaybackSession from '../models/PlatformPlaybackSession.js';
import PlatformConcurrencySnapshot from '../models/PlatformConcurrencySnapshot.js';
import { istDayStart } from './platformTime.js';

export const PLAYBACK_ACTIVE_WINDOW_MS = 30 * 1000;
export const PLAYBACK_HEARTBEAT_INTERVAL_SEC = 15;

const CLIENT_TYPES = new Set(['web', 'mobile', 'tv', 'desktop', 'unknown']);
const STATUSES = new Set(['playing', 'paused', 'stopped']);

function activeSince(now = new Date()) {
  return new Date(now.getTime() - PLAYBACK_ACTIVE_WINDOW_MS);
}

/**
 * Playback heartbeat. Pause/stop must be sent immediately so viewers drop out of counts.
 */
export async function upsertPlaybackHeartbeat({
  userId,
  institutionId = null,
  contentId = null,
  sessionId,
  clientType = 'unknown',
  status = 'playing',
  positionSeconds = 0,
}) {
  if (!userId || !sessionId) {
    const err = new Error('userId and sessionId are required');
    err.status = 400;
    throw err;
  }
  const now = new Date();
  const safeStatus = STATUSES.has(status) ? status : 'playing';
  const safeClient = CLIENT_TYPES.has(String(clientType).toLowerCase())
    ? String(clientType).toLowerCase()
    : 'unknown';

  const filter = {
    userId,
    sessionId: String(sessionId).trim(),
    contentId: contentId || null,
  };

  const doc = await PlatformPlaybackSession.findOneAndUpdate(
    filter,
    {
      $set: {
        institutionId: institutionId || null,
        clientType: safeClient,
        status: safeStatus,
        positionSeconds: Math.max(0, Number(positionSeconds) || 0),
        lastSeenAt: now,
      },
      $setOnInsert: {
        ...filter,
        startedAt: now,
      },
    },
    { upsert: true, new: true },
  );
  return doc;
}

export async function getConcurrentViewersSummary({ institutionId } = {}) {
  const since = activeSince();
  const match = {
    status: 'playing',
    lastSeenAt: { $gte: since },
  };
  if (institutionId) match.institutionId = institutionId;

  const rows = await PlatformPlaybackSession.find(match)
    .select('userId contentId clientType institutionId sessionId')
    .lean();

  const uniqueViewers = new Set(rows.map((r) => String(r.userId)));
  const byContent = new Map();
  const byInstitution = new Map();
  const byClient = { web: 0, mobile: 0, tv: 0, desktop: 0, unknown: 0 };
  const viewersByClient = {
    web: new Set(),
    mobile: new Set(),
    tv: new Set(),
    desktop: new Set(),
    unknown: new Set(),
  };

  for (const r of rows) {
    const uid = String(r.userId);
    byClient[r.clientType] = (byClient[r.clientType] || 0) + 1;
    viewersByClient[r.clientType]?.add(uid);

    const cid = r.contentId ? String(r.contentId) : 'unknown';
    if (!byContent.has(cid)) byContent.set(cid, { contentId: r.contentId, sessions: 0, viewers: new Set() });
    byContent.get(cid).sessions += 1;
    byContent.get(cid).viewers.add(uid);

    const iid = r.institutionId ? String(r.institutionId) : 'none';
    if (!byInstitution.has(iid)) {
      byInstitution.set(iid, { institutionId: r.institutionId, sessions: 0, viewers: new Set() });
    }
    byInstitution.get(iid).sessions += 1;
    byInstitution.get(iid).viewers.add(uid);
  }

  const summary = {
    windowSeconds: 30,
    concurrentViewers: uniqueViewers.size,
    uniqueConcurrentViewers: uniqueViewers.size,
    activePlaybackSessions: rows.length,
    byContent: [...byContent.values()]
      .map((e) => ({ contentId: e.contentId, viewers: e.viewers.size, sessions: e.sessions }))
      .sort((a, b) => b.viewers - a.viewers)
      .slice(0, 50),
    byInstitution: [...byInstitution.values()]
      .map((e) => ({
        institutionId: e.institutionId,
        viewers: e.viewers.size,
        sessions: e.sessions,
      }))
      .sort((a, b) => b.viewers - a.viewers),
    byClientSessions: byClient,
    byClientUniqueViewers: Object.fromEntries(
      Object.entries(viewersByClient).map(([k, set]) => [k, set.size]),
    ),
    asOf: new Date().toISOString(),
  };

  const bucket = new Date(Math.floor(Date.now() / 60000) * 60000);
  await PlatformConcurrencySnapshot.findOneAndUpdate(
    { bucketStart: bucket },
    {
      $max: {
        concurrentViewers: summary.concurrentViewers,
        playbackSessions: summary.activePlaybackSessions,
      },
      $setOnInsert: { bucketStart: bucket },
    },
    { upsert: true },
  ).catch(() => {});

  return summary;
}

export async function getTodayPeakViewers() {
  const start = istDayStart();
  const rows = await PlatformConcurrencySnapshot.find({ bucketStart: { $gte: start } })
    .sort({ concurrentViewers: -1 })
    .limit(1)
    .lean();
  if (!rows.length) {
    return { peakConcurrentViewers: 0, peakTime: null, source: 'no_snapshots_yet' };
  }
  return {
    peakConcurrentViewers: rows[0].concurrentViewers,
    peakTime: rows[0].bucketStart,
    source: 'PlatformConcurrencySnapshot',
  };
}
