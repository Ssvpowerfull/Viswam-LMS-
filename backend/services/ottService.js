import mongoose from 'mongoose';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttWatchlistItem from '../models/OttWatchlistItem.js';
import OttDailyActivity from '../models/OttDailyActivity.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { awardXp, VIDEO_COMPLETE_XP } from './gamificationService.js';
import { currentMonthKey } from './ottDownloadService.js';
import { loadMonthlyStreamRows, summarizeMonthlyStreams, requireReportMonth } from './ottMonthlyStreamService.js';
import { parseWatchSession, saveWatchSession } from './ottWatchSessionService.js';
import { resolveCatalogDisplayName } from '../utils/productCatalogMatch.js';
import { normalizeProductCode } from '../constants/products.js';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';
import { dayKeyFor } from '../utils/moduleUsageTime.js';

const COMPLETE_THRESHOLD = 92;
const ACTIVE_DAY_SECONDS = 10 * 60;

function utcDayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysAgoUtc(days) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

function utcStartOfDay(date = new Date()) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function addUtcDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function monthKeyRange(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!match) return monthKeyRange(currentMonthKey());
  const y = Number(match[1]);
  const m = Number(match[2]);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1)); // exclusive
  return { start, end };
}

/**
 * DAU/WAU/MAU windows anchored to a report month instead of the real clock,
 * so switching the "Report month" picker to a past month doesn't just keep
 * showing today's/this week's real-time numbers. MAU = active anytime in the
 * calendar month (up to the reference day); WAU = trailing 7 days ending on
 * the reference day; DAU = the reference day itself. The reference day is
 * the month's last day for a past month, or today for the current month —
 * so an old month's report can never pick up later real activity.
 */
function engagementWindowsForMonth(monthKey) {
  const { start: monthStart, end: monthEnd } = monthKeyRange(monthKey);
  const now = new Date();
  const referenceDay = monthEnd <= now ? utcStartOfDay(addUtcDays(monthEnd, -1)) : utcStartOfDay(now);
  const until = addUtcDays(referenceDay, 1);
  return {
    dau: { since: referenceDay, until },
    wau: { since: addUtcDays(referenceDay, -6), until },
    mau: { since: monthStart, until },
  };
}

/**
 * Teachers have no schoolId of their own — only students do. This normally
 * resolves via their admin's User.schoolId, but that forward-link can be
 * unset even when the school exists (e.g. older admin accounts created
 * before schools got their own collection), which would otherwise silently
 * drop every watch event for that school's teachers (recordOttDailyWatch
 * bails out with no schoolId). School.adminUserId is the reverse link and
 * is populated at school-creation time, so it's the more reliable fallback.
 */
async function resolveOttUserSchoolId(userId) {
  const user = await User.findById(userId).select('schoolId assignedAdmin role').lean();
  if (user?.schoolId) return user.schoolId;

  if (user && (user.role === 'student' || user.assignedAdmin)) {
    const { resolveSchoolForStudent } = await import('../utils/studentOttAccess.js');
    const { rememberStudentSchool } = await import('../utils/accountSchool.js');
    const school = await resolveSchoolForStudent(user);
    if (school?._id) {
      rememberStudentSchool(userId, school._id);
      return school._id;
    }
  }

  const teacher = await Teacher.findById(userId).select('adminId').lean();
  if (!teacher?.adminId) return null;
  const { findSchoolForAdminId } = await import('../utils/accountSchool.js');
  const school = await findSchoolForAdminId(teacher.adminId);
  return school?._id || null;
}

const tutorialContentCache = new Map();

function isAbacusProductCode(code) {
  const normalized = normalizeProductCode(code);
  return normalized === 'ABACUS' || /ABACUS/.test(normalized);
}

/** Abacus lesson videos count as Tutorial watch time, separate from other OTT. */
async function isAbacusTutorialContent(contentId) {
  const id = String(contentId || '');
  if (!mongoose.Types.ObjectId.isValid(id)) return false;
  if (tutorialContentCache.has(id)) return tutorialContentCache.get(id);
  const row = await Content.findById(id).select('productCode abacusCategory abacusLevel').lean();
  const tutorial = Boolean(
    row &&
      (isAbacusProductCode(row.productCode) ||
        String(row.abacusCategory || '').trim() ||
        String(row.abacusLevel || '').trim()),
  );
  tutorialContentCache.set(id, tutorial);
  return tutorial;
}

function tutorialDayKey(date = new Date()) {
  return dayKeyFor(date, DEFAULT_MODULE_USAGE_TIMEZONE);
}

/** Accumulate watch seconds for MAU/days-active (super-admin reports only). */
async function recordOttDailyWatch(userId, watchDeltaSeconds, platform = 'unknown', tutorial = false) {
  const delta = Math.max(0, Number(watchDeltaSeconds) || 0);
  if (delta <= 0 || !userId) return;
  try {
    const schoolId = await resolveOttUserSchoolId(userId);
    if (!schoolId) return;
    const dayKey = utcDayKey();
    const inc = { watchSeconds: delta };
    if (platform === 'mobile' || platform === 'desktop' || platform === 'web') {
      inc[`platformSeconds.${platform}`] = delta;
    }
    if (tutorial) inc[`tutorialWatchByDay.${tutorialDayKey()}`] = delta;
    await OttDailyActivity.findOneAndUpdate(
      { userId, dayKey },
      {
        $setOnInsert: { schoolId, dayKey, userId },
        $inc: inc,
      },
      { upsert: true },
    );
  } catch (err) {
    console.warn('Ott daily activity record failed:', err?.message || err);
  }
}

/**
 * Unique users with any OTT activity (watch / stream / download) in a window.
 * Super-admin engagement metrics only — not exposed on teacher/student usage panels.
 */
async function countActiveUsersInWindow({ schoolId = null, since, until = null }) {
  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;
  const userIds = new Set();

  const schoolMatch = schoolId
    ? { schoolId: new mongoose.Types.ObjectId(String(schoolId)) }
    : {};
  const dateRange = until ? { $gte: since, $lt: until } : { $gte: since };
  const dayKeyRange = until
    ? { $gte: utcDayKey(since), $lt: utcDayKey(until) }
    : { $gte: utcDayKey(since) };

  const [watchUsers, streamUsers, downloadUsers, dailyUsers] = await Promise.all([
    OttWatchProgress.aggregate([
      { $match: { lastWatchedAt: dateRange } },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      ...(schoolId
        ? [{ $match: { 'user.schoolId': new mongoose.Types.ObjectId(String(schoolId)) } }]
        : [{ $match: { 'user.schoolId': { $ne: null } } }]),
      { $group: { _id: '$userId' } },
    ]),
    OttVideoView.aggregate([
      { $match: { ...schoolMatch, lastViewedAt: dateRange } },
      { $group: { _id: '$userId' } },
    ]),
    OttDownload.aggregate([
      { $match: { ...schoolMatch, createdAt: dateRange } },
      { $group: { _id: '$userId' } },
    ]),
    OttDailyActivity.aggregate([
      {
        $match: {
          ...schoolMatch,
          dayKey: dayKeyRange,
          watchSeconds: { $gt: 0 },
        },
      },
      { $group: { _id: '$userId' } },
    ]),
  ]);

  for (const row of [...watchUsers, ...streamUsers, ...downloadUsers, ...dailyUsers]) {
    if (row?._id) userIds.add(String(row._id));
  }
  return userIds.size;
}

/**
 * Calendar days in the report month where the school (or the whole platform
 * when schoolId is null) accumulated >= 10 min of watch time. The threshold
 * applies to the day's combined total across users — the same figure the
 * "Watch time" card sums — so a day with 21 min spread over several learners
 * counts as active. Per-user days-active (ottUsageService) stays per user.
 */
async function countDaysActiveOver10Min(schoolId = null, monthKey = currentMonthKey()) {
  const match = {
    dayKey: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` },
    watchSeconds: { $gt: 0 },
    ...(schoolId
      ? { schoolId: new mongoose.Types.ObjectId(String(schoolId)) }
      : {}),
  };
  const rows = await OttDailyActivity.aggregate([
    { $match: match },
    { $group: { _id: '$dayKey', watchSeconds: { $sum: '$watchSeconds' } } },
    { $match: { watchSeconds: { $gte: ACTIVE_DAY_SECONDS } } },
    { $count: 'days' },
  ]);
  return rows[0]?.days || 0;
}

const EMPTY_ENGAGEMENT = { dau: 0, wau: 0, mau: 0, daysActiveOver10Min: 0 };

async function getEngagementMetrics(schoolId = null, monthKey = currentMonthKey()) {
  try {
    const windows = engagementWindowsForMonth(monthKey);
    const [dau, wau, mau, daysActiveOver10Min] = await Promise.all([
      countActiveUsersInWindow({ schoolId, ...windows.dau }),
      countActiveUsersInWindow({ schoolId, ...windows.wau }),
      countActiveUsersInWindow({ schoolId, ...windows.mau }),
      countDaysActiveOver10Min(schoolId, monthKey),
    ]);
    return { dau, wau, mau, daysActiveOver10Min };
  } catch (err) {
    console.warn('OTT engagement metrics failed:', err?.message || err);
    return { ...EMPTY_ENGAGEMENT };
  }
}

/**
 * Batch engagement for school list + platform totals.
 * One 30-day scan per source, then bucket into DAU/WAU/MAU in memory.
 */
async function getEngagementMetricsBundle(monthKey = currentMonthKey()) {
  const bySchool = new Map();
  const platform = {
    dauUsers: new Set(),
    wauUsers: new Set(),
    mauUsers: new Set(),
    /** dayKey -> combined watch seconds that day (all users). */
    daySeconds: new Map(),
  };
  const ensure = (schoolId) => {
    const key = String(schoolId);
    if (!bySchool.has(key)) {
      bySchool.set(key, {
        dauUsers: new Set(),
        wauUsers: new Set(),
        mauUsers: new Set(),
        daySeconds: new Map(),
      });
    }
    return bySchool.get(key);
  };
  const addDaySeconds = (map, dayKey, seconds) => {
    map.set(dayKey, (map.get(dayKey) || 0) + seconds);
  };
  // Days active (>= 10 min) is judged on the day's combined total, matching
  // the month watch-time figure shown beside it — not on any single user.
  const countActiveDays = (map) => {
    let days = 0;
    for (const seconds of map.values()) if (seconds >= ACTIVE_DAY_SECONDS) days += 1;
    return days;
  };

  try {
    const OttDownload = (await import('../models/OttDownload.js')).default;
    const OttVideoView = (await import('../models/OttVideoView.js')).default;
    const windows = engagementWindowsForMonth(monthKey);
    const sinceMau = windows.mau.since;
    const sinceWau = windows.wau.since;
    const sinceDau = windows.dau.since;
    // All three windows share the same reference-day upper bound, so a past
    // month's report can't pick up activity that happened after that month.
    const until = windows.mau.until;
    const monthStartKey = `${monthKey}-01`;
    const dailySinceKey =
      monthStartKey < utcDayKey(sinceMau) ? monthStartKey : utcDayKey(sinceMau);
    const dailyUntilKey = utcDayKey(until);

    const mark = (schoolId, userId, at) => {
      if (!schoolId || !userId || !at) return;
      const t = at instanceof Date ? at : new Date(at);
      if (Number.isNaN(t.getTime()) || t < sinceMau || t >= until) return;
      const row = ensure(schoolId);
      const uid = String(userId);
      row.mauUsers.add(uid);
      platform.mauUsers.add(uid);
      if (t >= sinceWau) {
        row.wauUsers.add(uid);
        platform.wauUsers.add(uid);
      }
      if (t >= sinceDau) {
        row.dauUsers.add(uid);
        platform.dauUsers.add(uid);
      }
    };

    const [watchRows, streamRows, downloadRows] = await Promise.all([
      OttWatchProgress.aggregate([
        { $match: { lastWatchedAt: { $gte: sinceMau, $lt: until } } },
        {
          $lookup: {
            from: 'users',
            localField: 'userId',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: '$user' },
        { $match: { 'user.schoolId': { $ne: null } } },
        {
          $group: {
            _id: { schoolId: '$user.schoolId', userId: '$userId' },
            at: { $max: '$lastWatchedAt' },
          },
        },
      ]),
      OttVideoView.aggregate([
        { $match: { lastViewedAt: { $gte: sinceMau, $lt: until } } },
        {
          $group: {
            _id: { schoolId: '$schoolId', userId: '$userId' },
            at: { $max: '$lastViewedAt' },
          },
        },
      ]),
      OttDownload.aggregate([
        { $match: { createdAt: { $gte: sinceMau, $lt: until } } },
        {
          $group: {
            _id: { schoolId: '$schoolId', userId: '$userId' },
            at: { $max: '$createdAt' },
          },
        },
      ]),
    ]);

    let dailyRows = [];
    try {
      dailyRows = await OttDailyActivity.aggregate([
        { $match: { dayKey: { $gte: dailySinceKey, $lt: dailyUntilKey }, watchSeconds: { $gt: 0 } } },
        {
          $group: {
            _id: { schoolId: '$schoolId', userId: '$userId', dayKey: '$dayKey' },
            watchSeconds: { $sum: '$watchSeconds' },
          },
        },
      ]);
    } catch (dailyErr) {
      console.warn('OTT daily activity aggregate skipped:', dailyErr?.message || dailyErr);
    }

    for (const row of watchRows) mark(row?._id?.schoolId, row?._id?.userId, row.at);
    for (const row of streamRows) mark(row?._id?.schoolId, row?._id?.userId, row.at);
    for (const row of downloadRows) mark(row?._id?.schoolId, row?._id?.userId, row.at);

    for (const row of dailyRows) {
      const schoolId = row?._id?.schoolId;
      const userId = row?._id?.userId;
      const dayKey = row?._id?.dayKey;
      if (!schoolId || !userId || !dayKey) continue;
      const dayDate = new Date(`${dayKey}T00:00:00.000Z`);
      mark(schoolId, userId, dayDate);
      if (String(dayKey).startsWith(`${monthKey}-`)) {
        const seconds = Number(row.watchSeconds) || 0;
        addDaySeconds(ensure(schoolId).daySeconds, String(dayKey), seconds);
        addDaySeconds(platform.daySeconds, String(dayKey), seconds);
      }
    }

    const schools = new Map();
    for (const [id, row] of bySchool) {
      schools.set(id, {
        dau: row.dauUsers.size,
        wau: row.wauUsers.size,
        mau: row.mauUsers.size,
        daysActiveOver10Min: countActiveDays(row.daySeconds),
      });
    }

    return {
      schools,
      platform: {
        dau: platform.dauUsers.size,
        wau: platform.wauUsers.size,
        mau: platform.mauUsers.size,
        daysActiveOver10Min: countActiveDays(platform.daySeconds),
      },
    };
  } catch (err) {
    console.warn('OTT engagement metrics failed:', err?.message || err);
    return { schools: new Map(), platform: { ...EMPTY_ENGAGEMENT } };
  }
}

function pickLatestVideo(rows, atField) {
  let best = null;
  for (const row of rows || []) {
    const at = row?.[atField] ? new Date(row[atField]) : null;
    if (!at || Number.isNaN(at.getTime())) continue;
    if (!best || at > best.at) {
      best = {
        contentId: String(row.contentId || row._id || ''),
        title: row.title || 'Untitled video',
        at,
      };
    }
  }
  if (!best) return null;
  return {
    contentId: best.contentId,
    title: best.title,
    at: best.at.toISOString(),
  };
}

export async function getProgressMap(userId) {
  const rows = await OttWatchProgress.find({ userId }).lean();
  const map = {};
  for (const r of rows) {
    map[String(r.contentId)] = {
      videoId: String(r.contentId),
      positionSeconds: r.positionSeconds || 0,
      durationSeconds: r.durationSeconds || 0,
      updatedAt: r.lastWatchedAt?.toISOString?.() || r.updatedAt,
      completed: !!r.completed,
      progressPercent: r.progressPercent || 0,
      watchTimeSeconds: r.watchTimeSeconds || 0,
      title: r.title || '',
    };
  }
  return map;
}

export async function upsertWatchProgress(userId, payload) {
  const {
    contentId,
    positionSeconds = 0,
    durationSeconds = 0,
    watchTimeDelta = 0,
    title = '',
    subjectId,
    playbackMode,
    clientPlatform,
  } = payload;

  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw new Error('Invalid contentId');
  }

  const session = parseWatchSession(payload);
  const countsWatchTime = Number(watchTimeDelta) > 0 || (session?.seconds || 0) > 0;
  const tutorial = countsWatchTime
    ? await isAbacusTutorialContent(contentId).catch(() => false)
    : false;

  const existing = await OttWatchProgress.findOne({ userId, contentId }).lean();
  const durRaw = Number(durationSeconds);
  const dur =
    Number.isFinite(durRaw) && durRaw > 0
      ? durRaw
      : Math.max(0, Number(existing?.durationSeconds) || 0);
  const pos = Math.max(0, Number(positionSeconds) || 0);
  // Never compute 0% just because HLS/embed hasn't reported a finite duration yet —
  // that used to $set progressPercent:0 and wipe a previously recorded watch %.
  const hasDuration = dur > 0;
  const progressPercent = hasDuration
    ? Math.min(100, Math.round((pos / dur) * 100))
    : Math.max(0, Number(existing?.progressPercent) || 0);
  const completed = hasDuration
    ? progressPercent >= COMPLETE_THRESHOLD || !!existing?.completed
    : !!existing?.completed;

  const delta = Math.max(0, Number(watchTimeDelta) || 0);
  const { normalizeUsagePlatform } = await import('../utils/moduleUsagePlatform.js');
  const platform = normalizeUsagePlatform(clientPlatform);
  const schoolId = existing?.schoolId || await resolveOttUserSchoolId(userId);
  const fields = {
    positionSeconds: pos,
    lastWatchedAt: new Date(),
  };
  if (hasDuration) {
    fields.durationSeconds = dur;
    fields.progressPercent = progressPercent;
    fields.completed = completed;
  }
  if (title || !existing?.title) fields.title = title || '';
  if (subjectId || !existing?.subjectId) fields.subjectId = subjectId || undefined;
  if (schoolId) fields.schoolId = schoolId;

  const increments = { watchTimeSeconds: delta };
  const monthPath = `monthlyProgress.${currentMonthKey(fields.lastWatchedAt)}`;
  fields[`${monthPath}.lastWatchedAt`] = fields.lastWatchedAt;
  increments[`${monthPath}.watchTimeSeconds`] = delta;
  const maximums = {};
  if (hasDuration) {
    maximums[`${monthPath}.progressPercent`] = progressPercent;
  }
  if (playbackMode === 'stream' || playbackMode === 'download') {
    fields[`${playbackMode}.lastWatchedAt`] = fields.lastWatchedAt;
    increments[`${playbackMode}.watchTimeSeconds`] = delta;
    if (hasDuration) {
      maximums[`${playbackMode}.progressPercent`] = progressPercent;
    }
  }
  if (platform === 'mobile' || platform === 'desktop' || platform === 'web') {
    increments[`platformSeconds.${platform}`] = delta;
    increments[`${monthPath}.platformSeconds.${platform}`] = delta;
  }

  const tutorialKey = tutorial
    ? tutorialDayKey(session?.watchedAt || fields.lastWatchedAt)
    : '';
  const row = session
    ? await saveWatchSession(userId, contentId, schoolId, session, fields, playbackMode, platform, tutorialKey)
    : await OttWatchProgress.findOneAndUpdate(
    { userId, contentId },
    {
      $set: fields,
      $inc: increments,
      ...(Object.keys(maximums).length ? { $max: maximums } : {}),
    },
    { upsert: true, new: true, runValidators: true },
  ).lean();

  if (!session && delta > 0) {
    await recordOttDailyWatch(userId, delta, platform, tutorial);
  }

  let xpAwarded = 0;
  if (completed && !existing?.xpAwardedForComplete) {
    await OttWatchProgress.updateOne(
      { _id: row._id },
      { $set: { xpAwardedForComplete: true } },
    );
    await awardXp(userId, VIDEO_COMPLETE_XP, { videoCompleted: true });
    xpAwarded = VIDEO_COMPLETE_XP;
  }

  return {
    progress: {
      videoId: String(row.contentId),
      positionSeconds: row.positionSeconds,
      durationSeconds: row.durationSeconds,
      updatedAt: row.lastWatchedAt,
      completed: row.completed,
      progressPercent: row.progressPercent,
    },
    xpAwarded,
  };
}

export async function getContinueWatching(userId, limit = 12) {
  const rows = await OttWatchProgress.find({
    userId,
    completed: false,
    positionSeconds: { $gt: 5 },
  })
    .sort({ lastWatchedAt: -1 })
    .limit(limit)
    .lean();
  return rows.map((r) => String(r.contentId));
}

export async function getWatchlistIds(userId) {
  const rows = await OttWatchlistItem.find({ userId }).sort({ createdAt: -1 }).lean();
  return rows.map((r) => String(r.contentId));
}

export async function toggleWatchlist(userId, contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw new Error('Invalid contentId');
  }
  const existing = await OttWatchlistItem.findOne({ userId, contentId });
  if (existing) {
    await OttWatchlistItem.deleteOne({ _id: existing._id });
    return { inList: false };
  }
  await OttWatchlistItem.create({ userId, contentId });
  return { inList: true };
}

export async function getStudentOttAnalytics(userId) {
  const rows = await OttWatchProgress.find({ userId }).lean();
  const totalWatchSeconds = rows.reduce((s, r) => s + (r.watchTimeSeconds || 0), 0);
  const completedCount = rows.filter((r) => r.completed).length;
  const inProgress = rows.filter((r) => !r.completed && r.positionSeconds > 0).length;
  const user = await User.findById(userId).select('gamification studyStreak fullName').lean();

  return {
    totalWatchMinutes: Math.round(totalWatchSeconds / 60),
    videosStarted: rows.length,
    videosCompleted: completedCount,
    inProgress,
    completionRate:
      rows.length > 0 ? Math.round((completedCount / rows.length) * 100) : 0,
    gamification: user?.gamification,
    streak: user?.studyStreak?.current || 0,
  };
}

/** School-scoped analytics for admin */
export async function getSchoolOttAnalytics(schoolId) {
  const { adminIdsForSchool, studentRosterFilter } = await import('../utils/accountSchool.js');
  const scope = await adminIdsForSchool(schoolId);
  const students = await User.find(studentRosterFilter(scope.schoolId, scope.adminIds))
    .select('_id fullName')
    .lean();
  const studentIds = students.map((s) => s._id);
  if (!studentIds.length) {
    const OttDownload = (await import('../models/OttDownload.js')).default;
    const OttVideoView = (await import('../models/OttVideoView.js')).default;
    const [totalDownloads, streamAgg, viewLimitHits] = await Promise.all([
      OttDownload.countDocuments({ schoolId }),
      OttVideoView.aggregate([
        { $match: { schoolId } },
        { $group: { _id: null, views: { $sum: '$totalViews' } } },
      ]),
      OttVideoView.countDocuments({
        schoolId,
        $expr: { $and: [{ $ne: ['$maxViews', null] }, { $gte: ['$totalViews', '$maxViews'] }] },
      }),
    ]);
    return {
      activeStudents: 0,
      totalStudents: 0,
      totalWatchMinutes: 0,
      videosCompleted: 0,
      engagementRate: 0,
      totalDownloads,
      totalStreams: streamAgg[0]?.views || 0,
      viewLimitViolations: viewLimitHits,
      topLearners: [],
    };
  }

  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;

  const [rows, totalDownloads, streamAgg, viewLimitHits] = await Promise.all([
    OttWatchProgress.find({ userId: { $in: studentIds } }).lean(),
    OttDownload.countDocuments({ schoolId }),
    OttVideoView.aggregate([
      { $match: { schoolId } },
      { $group: { _id: null, views: { $sum: '$totalViews' } } },
    ]),
    OttVideoView.countDocuments({
      schoolId,
      $expr: { $and: [{ $ne: ['$maxViews', null] }, { $gte: ['$totalViews', '$maxViews'] }] },
    }),
  ]);
  const totalStreamViews = streamAgg[0]?.views || 0;
  const byUser = new Map();
  for (const r of rows) {
    const uid = String(r.userId);
    if (!byUser.has(uid)) {
      byUser.set(uid, { watchSeconds: 0, completed: 0 });
    }
    const u = byUser.get(uid);
    u.watchSeconds += r.watchTimeSeconds || 0;
    if (r.completed) u.completed += 1;
  }

  const topLearners = students
    .map((s) => {
      const stats = byUser.get(String(s._id)) || { watchSeconds: 0, completed: 0 };
      return {
        studentId: String(s._id),
        name: s.fullName,
        watchMinutes: Math.round(stats.watchSeconds / 60),
        videosCompleted: stats.completed,
      };
    })
    .sort((a, b) => b.watchMinutes - a.watchMinutes)
    .slice(0, 10);

  return {
    activeStudents: byUser.size,
    totalStudents: students.length,
    totalWatchMinutes: Math.round(rows.reduce((s, r) => s + (r.watchTimeSeconds || 0), 0) / 60),
    videosCompleted: rows.filter((r) => r.completed).length,
    engagementRate:
      students.length > 0 ? Math.round((byUser.size / students.length) * 100) : 0,
    totalDownloads,
    totalStreams: totalStreamViews,
    viewLimitViolations: viewLimitHits,
    topLearners,
  };
}

export async function getPlatformOttAnalytics() {
  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;
  const Content = (await import('../models/Content.js')).default;

  const [totalProgress, completed, students, totalDownloads, totalStreams, viewLimitHits] =
    await Promise.all([
      OttWatchProgress.countDocuments(),
      OttWatchProgress.countDocuments({ completed: true }),
      User.countDocuments({ role: 'student', isActive: { $ne: false } }),
      OttDownload.countDocuments(),
      OttVideoView.aggregate([{ $group: { _id: null, views: { $sum: '$totalViews' } } }]),
      OttVideoView.countDocuments({
        $expr: { $and: [{ $ne: ['$maxViews', null] }, { $gte: ['$totalViews', '$maxViews'] }] },
      }),
    ]);

  const agg = await OttWatchProgress.aggregate([
    { $group: { _id: null, watch: { $sum: '$watchTimeSeconds' } } },
  ]);
  const downloadBytesAgg = await OttDownload.aggregate([
    { $group: { _id: null, bytes: { $sum: '$bytes' } } },
  ]);
  const totalWatchSeconds = agg[0]?.watch || 0;
  const totalStreamViews = totalStreams[0]?.views || 0;
  const totalDownloadBytes = downloadBytesAgg[0]?.bytes || 0;

  const [topDownloaded, topStreamed, topSchools] = await Promise.all([
    OttDownload.aggregate([
      { $group: { _id: '$contentId', count: { $sum: 1 }, bytes: { $sum: '$bytes' } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    OttVideoView.aggregate([
      { $group: { _id: '$contentId', views: { $sum: '$totalViews' } } },
      { $sort: { views: -1 } },
      { $limit: 8 },
    ]),
    OttDownload.aggregate([
      { $group: { _id: '$schoolId', downloads: { $sum: 1 }, bytes: { $sum: '$bytes' } } },
      { $sort: { downloads: -1 } },
      { $limit: 8 },
    ]),
  ]);

  const contentIds = [
    ...new Set([
      ...topDownloaded.map((r) => String(r._id)),
      ...topStreamed.map((r) => String(r._id)),
    ]),
  ];
  const contentRows = await Content.find({ _id: { $in: contentIds } })
    .select('title')
    .lean();
  const titleById = new Map(contentRows.map((c) => [String(c._id), c.title]));

  const recent = await OttWatchProgress.find()
    .sort({ lastWatchedAt: -1 })
    .limit(10)
    .populate('userId', 'fullName')
    .lean();

  return {
    totalStudents: students,
    totalWatchSessions: totalProgress,
    videosCompleted: completed,
    totalWatchHours: Math.round(totalWatchSeconds / 3600),
    completionRate: totalProgress > 0 ? Math.round((completed / totalProgress) * 100) : 0,
    totalDownloads,
    totalStreams: totalStreamViews,
    downloadQuotaBytesUsed: totalDownloadBytes,
    downloadQuotaGBUsed: Number((totalDownloadBytes / 1024 ** 3).toFixed(2)),
    viewLimitViolations: viewLimitHits,
    mostDownloadedVideos: topDownloaded.map((r) => ({
      contentId: String(r._id),
      title: titleById.get(String(r._id)) || 'Video',
      downloads: r.count,
      bytes: r.bytes,
    })),
    mostWatchedVideos: topStreamed.map((r) => ({
      contentId: String(r._id),
      title: titleById.get(String(r._id)) || 'Video',
      streamViews: r.views,
    })),
    topSchoolsByDownloads: topSchools.map((r) => ({
      schoolId: String(r._id),
      downloads: r.downloads,
      bytes: r.bytes,
    })),
    recentActivity: recent.map((r) => ({
      studentName: r.userId?.fullName || 'Student',
      title: r.title,
      progressPercent: r.progressPercent,
      lastWatchedAt: r.lastWatchedAt,
    })),
  };
}

function bytesToGb(bytes) {
  return Number((Number(bytes || 0) / 1024 ** 3).toFixed(2));
}

function analyticsProductCodes(row) {
  return [...new Set([
    ...(Array.isArray(row?.productCodes) ? row.productCodes : []),
    ...(Array.isArray(row?.productAssignments)
      ? row.productAssignments.map((assignment) => assignment?.productCode)
      : []),
    row?.primaryProductCode,
  ].map((code) => String(code || '').trim().toUpperCase()).filter(Boolean))];
}

/** Per-school OTT download, stream, and watch-time rollup for super-admin analytics. */
export async function getSchoolsOttUsageAnalytics(opts = {}) {
  const { currentMonthKey, getQuotaLimits, getDeliveryPolicy } = await import('./ottDownloadService.js');
  const { mergeOttRestrictions } = await import('./ottRestrictionService.js');
  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;
  const School = (await import('../models/School.js')).default;
  const Product = (await import('../models/Product.js')).default;

  const monthKey = requireReportMonth(opts.monthKey || currentMonthKey());

  const [schools, monthDownloadAgg, totalDownloadAgg, streamRows, watchAgg, progressWatchAgg, uniqueDlAgg, userPeakAgg, products] =
    await Promise.all([
    School.find({ isActive: { $ne: false } })
      .select('name ottRestrictions productCodes productAssignments primaryProductCode')
      .lean(),
    OttDownload.aggregate([
      { $match: { monthKey } },
      {
        $group: {
          _id: '$schoolId',
          monthDownloads: { $sum: 1 },
          monthBytes: { $sum: '$bytes' },
        },
      },
    ]),
    OttDownload.aggregate([
      {
        $group: {
          _id: '$schoolId',
          totalDownloads: { $sum: 1 },
          totalBytes: { $sum: '$bytes' },
        },
      },
    ]),
    loadMonthlyStreamRows({}, monthKey),
    // Month-scoped watch time from the daily ledger (stream + download).
    OttDailyActivity.aggregate([
      { $match: { dayKey: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` } } },
      {
        $group: {
          _id: '$schoolId',
          watchSeconds: { $sum: '$watchSeconds' },
        },
      },
    ]),
    OttWatchProgress.aggregate([
      {
        $match: { [`monthlyProgress.${monthKey}.watchTimeSeconds`]: { $gt: 0 } },
      },
      {
        $group: {
          _id: '$schoolId',
          watchSeconds: { $sum: `$monthlyProgress.${monthKey}.watchTimeSeconds` },
        },
      },
    ]),
    OttDownload.aggregate([
      { $match: { monthKey } },
      { $group: { _id: '$schoolId', videos: { $addToSet: '$contentId' } } },
    ]),
    // Peak per-user bytes this month — quota is per user, not school-wide.
    OttDownload.aggregate([
      { $match: { monthKey } },
      { $group: { _id: { schoolId: '$schoolId', userId: '$userId' }, userBytes: { $sum: '$bytes' } } },
      {
        $group: {
          _id: '$_id.schoolId',
          peakUserBytes: { $max: '$userBytes' },
          activeDownloadUsers: { $sum: 1 },
        },
      },
    ]),
    Product.find({ isActive: { $ne: false } }).select('code name').lean(),
  ]);

  const productNameByCode = new Map(
    products.map((product) => [String(product.code || '').toUpperCase(), product.name || product.code]),
  );

  // Engagement is best-effort — never block the school download/stream report.
  const engagementBundle = await getEngagementMetricsBundle(monthKey);
  const engagementBySchool = engagementBundle.schools;
  const platformEngagement = engagementBundle.platform;

  const monthBySchool = new Map(monthDownloadAgg.map((r) => [String(r._id), r]));
  const totalDlBySchool = new Map(totalDownloadAgg.map((r) => [String(r._id), r]));
  const streamBySchool = new Map();
  for (const row of streamRows) {
    const id = String(row._id.schoolId);
    if (!streamBySchool.has(id)) streamBySchool.set(id, []);
    streamBySchool.get(id).push(row);
  }
  const watchBySchool = new Map(watchAgg.map((r) => [String(r._id), r]));
  const progressWatchBySchool = new Map(progressWatchAgg.map((r) => [String(r._id), r]));
  const uniqueDlBySchool = new Map(uniqueDlAgg.map((r) => [String(r._id), (r.videos || []).length]));
  const peakBySchool = new Map(userPeakAgg.map((r) => [String(r._id), r]));

  const schoolRows = schools.map((school) => {
    const id = String(school._id);
    const month = monthBySchool.get(id);
    const totalDl = totalDlBySchool.get(id);
    const streams = summarizeMonthlyStreams(streamBySchool.get(id) || []);
    const watch = watchBySchool.get(id);
    const progressWatch = progressWatchBySchool.get(id);
    const peak = peakBySchool.get(id);
    const engagement = engagementBySchool.get(id) || {
      dau: 0,
      wau: 0,
      mau: 0,
      daysActiveOver10Min: 0,
    };
    const monthBytes = month?.monthBytes || 0;
    const totalBytes = totalDl?.totalBytes || 0;
    const restrictions = mergeOttRestrictions(school);
    const limits = getQuotaLimits(restrictions);
    const delivery = getDeliveryPolicy(restrictions);
    const downloadQuotaGB = limits.schoolMonthlyDownloadGB || 0;
    const quotaCapBytes = downloadQuotaGB > 0 ? downloadQuotaGB * 1024 ** 3 : 0;
    const peakUserBytes = peak?.peakUserBytes || 0;
    // Cap is per user — % is heaviest user's usage vs their monthly GB, not school total ÷ one user.
    const quotaUsedPercent =
      quotaCapBytes > 0 ? Math.min(100, Math.round((peakUserBytes / quotaCapBytes) * 100)) : 0;
    return {
      schoolId: id,
      schoolName: school.name || 'School',
      products: analyticsProductCodes(school).map((code) =>
        resolveCatalogDisplayName(code, productNameByCode.get(code) || code),
      ),
      monthKey,
      monthBytes,
      monthGB: bytesToGb(monthBytes),
      totalBytes,
      totalGB: bytesToGb(totalBytes),
      monthDownloads: month?.monthDownloads || 0,
      totalDownloads: totalDl?.totalDownloads || 0,
      videosDownloaded: uniqueDlBySchool.get(id) || 0,
      videosStreamed: streams.videos.length,
      totalStreams: streams.totalStreams,
      streamHistoryIncomplete: streams.streamHistoryIncomplete,
      streamHistoryNote: streams.streamHistoryNote,
      watchMinutes: Math.round(
        Math.max(watch?.watchSeconds || 0, progressWatch?.watchSeconds || 0) / 60,
      ),
      daysActiveOver10Min: engagement.daysActiveOver10Min,
      dau: engagement.dau,
      wau: engagement.wau,
      mau: engagement.mau,
      downloadQuotaGB,
      perUserMonthlyDownloadGB: downloadQuotaGB,
      peakUserBytes,
      activeDownloadUsers: peak?.activeDownloadUsers || 0,
      downloadsEnabled: delivery.downloadsEnabled,
      quotaUsedPercent,
    };
  });

  schoolRows.sort((a, b) => b.monthBytes - a.monthBytes || b.totalStreams - a.totalStreams);

  const platformMonthBytes = schoolRows.reduce((sum, r) => sum + r.monthBytes, 0);
  const platformTotalBytes = schoolRows.reduce((sum, r) => sum + r.totalBytes, 0);

  return {
    monthKey,
    platform: {
      monthBytes: platformMonthBytes,
      monthGB: bytesToGb(platformMonthBytes),
      totalBytes: platformTotalBytes,
      totalGB: bytesToGb(platformTotalBytes),
      totalDownloads: schoolRows.reduce((sum, r) => sum + r.totalDownloads, 0),
      monthDownloads: schoolRows.reduce((sum, r) => sum + r.monthDownloads, 0),
      totalStreams: schoolRows.reduce((sum, r) => sum + r.totalStreams, 0),
      streamHistoryIncomplete: schoolRows.some((r) => r.streamHistoryIncomplete),
      totalWatchMinutes: schoolRows.reduce((sum, r) => sum + r.watchMinutes, 0),
      daysActiveOver10Min: platformEngagement.daysActiveOver10Min,
      dau: platformEngagement.dau,
      wau: platformEngagement.wau,
      mau: platformEngagement.mau,
    },
    schools: schoolRows,
  };
}

async function enrichContentTitles(contentIds) {
  if (!contentIds.length) return new Map();
  const Content = (await import('../models/Content.js')).default;
  const rows = await Content.find({ _id: { $in: contentIds } })
    .select('title')
    .lean();
  return new Map(rows.map((c) => [String(c._id), c.title || 'Untitled video']));
}

/** Per-school drill-down — downloaded & streamed video lists + quota snapshot. */
export async function getSchoolOttUsageDetail(schoolId, opts = {}) {
  const { currentMonthKey, getQuotaStatusForSchool } = await import('./ottDownloadService.js');
  const { getSchoolUsersOttUsageBySchoolId } = await import('./ottUsageService.js');
  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;
  const School = (await import('../models/School.js')).default;

  if (!mongoose.Types.ObjectId.isValid(schoolId)) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }

  const school = await School.findById(schoolId).lean();
  if (!school) throw Object.assign(new Error('School not found'), { status: 404 });

  const monthKey = requireReportMonth(opts.monthKey || currentMonthKey());
  const sid = new mongoose.Types.ObjectId(String(schoolId));

  const [monthDlByContent, allDlByContent, streamRows, watchAgg, progressWatchAgg, quota, usersUsage, engagement] =
    await Promise.all([
    OttDownload.aggregate([
      { $match: { schoolId: sid, monthKey } },
      {
        $group: {
          _id: '$contentId',
          downloadCount: { $sum: 1 },
          bytes: { $sum: '$bytes' },
          title: { $first: '$title' },
          lastDownloadedAt: { $max: '$createdAt' },
        },
      },
      { $sort: { bytes: -1 } },
    ]),
    OttDownload.aggregate([
      { $match: { schoolId: sid } },
      {
        $group: {
          _id: '$contentId',
          downloadCount: { $sum: 1 },
          bytes: { $sum: '$bytes' },
          title: { $first: '$title' },
          lastDownloadedAt: { $max: '$createdAt' },
        },
      },
      { $sort: { bytes: -1 } },
    ]),
    loadMonthlyStreamRows({ schoolId: sid }, monthKey),
    OttDailyActivity.aggregate([
      { $match: { schoolId: sid, dayKey: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` } } },
      { $group: { _id: null, watchSeconds: { $sum: '$watchSeconds' } } },
    ]),
    OttWatchProgress.aggregate([
      {
        $match: {
          schoolId: sid,
          [`monthlyProgress.${monthKey}.watchTimeSeconds`]: { $gt: 0 },
        },
      },
      { $group: { _id: null, watchSeconds: { $sum: `$monthlyProgress.${monthKey}.watchTimeSeconds` } } },
    ]),
    getQuotaStatusForSchool(school, monthKey),
    getSchoolUsersOttUsageBySchoolId(schoolId, { monthKey }),
    getEngagementMetrics(schoolId, monthKey),
  ]);

  const monthlyStreams = summarizeMonthlyStreams(streamRows);
  const streamByContent = monthlyStreams.videos;
  const contentIds = [
    ...new Set([
      ...monthDlByContent.map((r) => String(r._id)),
      ...streamByContent.map((r) => String(r._id)),
    ]),
  ];
  const titleById = await enrichContentTitles(contentIds);

  const resolveTitle = (contentId, fallback) =>
    titleById.get(String(contentId)) || fallback || 'Untitled video';


  // Retained month snapshots prevent later lifetime progress from leaking
  // into historical reports.
  const schoolUserIds = (usersUsage?.users || [])
    .map((u) => u.userId)
    .filter((id) => mongoose.Types.ObjectId.isValid(String(id)))
    .map((id) => new mongoose.Types.ObjectId(String(id)));
  const progressByContentId = new Map();
  if (schoolUserIds.length && contentIds.length) {
    const progressRows = await OttWatchProgress.aggregate([
      {
        $match: {
          userId: { $in: schoolUserIds },
          contentId: { $in: contentIds.map((id) => new mongoose.Types.ObjectId(id)) },
          [`monthlyProgress.${monthKey}.lastWatchedAt`]: { $exists: true },
        },
      },
      {
        $group: {
          _id: '$contentId',
          avgPercentWatched: { $avg: `$monthlyProgress.${monthKey}.progressPercent` },
          viewerCount: { $sum: 1 },
        },
      },
    ]);
    for (const row of progressRows) {
      progressByContentId.set(String(row._id), {
        avgPercentWatched: Math.round(row.avgPercentWatched || 0),
        viewerCount: row.viewerCount || 0,
      });
    }
  }
  const resolveProgress = (contentId) =>
    progressByContentId.get(String(contentId)) || { viewerCount: 0 };

  const downloadedVideos = monthDlByContent.map((r) => {
    const id = String(r._id);
    return {
      contentId: id,
      title: resolveTitle(id, r.title),
      downloadCount: r.downloadCount,
      totalBytes: r.bytes,
      monthDownloadCount: r.downloadCount || 0,
      monthBytes: r.bytes || 0,
      lastDownloadedAt: r.lastDownloadedAt,
      ...resolveProgress(id),
    };
  });

  const streamedVideos = streamByContent.map((r) => ({
    contentId: String(r._id),
    title: resolveTitle(r._id),
    streamViews: r.streamViews,
    lastStreamedAt: r.lastStreamedAt,
    ...resolveProgress(r._id),
  }));

  const monthBytes = monthDlByContent.reduce((sum, r) => sum + (r.bytes || 0), 0);
  const totalBytes = allDlByContent.reduce((sum, r) => sum + (r.bytes || 0), 0);
  const monthDownloads = monthDlByContent.reduce((sum, r) => sum + (r.downloadCount || 0), 0);
  const totalDownloads = allDlByContent.reduce((sum, r) => sum + (r.downloadCount || 0), 0);
  const totalStreams = streamByContent.reduce((sum, r) => sum + (r.streamViews || 0), 0);
  const lastVideoDownloaded = pickLatestVideo(downloadedVideos, 'lastDownloadedAt');
  const lastVideoStreamed = pickLatestVideo(streamedVideos, 'lastStreamedAt');

  return {
    schoolId: String(schoolId),
    schoolName: school.name || 'School',
    monthKey,
    summary: {
      monthBytes,
      monthGB: bytesToGb(monthBytes),
      totalBytes,
      totalGB: bytesToGb(totalBytes),
      monthDownloads,
      totalDownloads,
      totalStreams,
      streamHistoryIncomplete: monthlyStreams.streamHistoryIncomplete,
      streamHistoryNote: monthlyStreams.streamHistoryNote,
      watchMinutes: Math.round(
        Math.max(watchAgg[0]?.watchSeconds || 0, progressWatchAgg[0]?.watchSeconds || 0) / 60,
      ),
      uniqueDownloadedVideos: downloadedVideos.length,
      uniqueStreamedVideos: streamedVideos.length,
      daysActiveOver10Min: engagement.daysActiveOver10Min,
      dau: engagement.dau,
      wau: engagement.wau,
      mau: engagement.mau,
      lastVideoDownloaded,
      lastVideoStreamed,
    },
    quota: quota
      ? {
          monthKey: quota.monthKey,
          schoolBytesUsed: quota.schoolBytesUsed ?? quota.schoolAggregateBytesUsed ?? monthBytes,
          schoolAggregateBytesUsed: quota.schoolAggregateBytesUsed ?? monthBytes,
          schoolMonthlyDownloadGB: quota.schoolMonthlyDownloadGB,
          perUserMonthlyDownloadGB:
            quota.perUserMonthlyDownloadGB ?? quota.schoolMonthlyDownloadGB,
          peakUserBytesUsed: quota.peakUserBytesUsed || 0,
          peakQuotaUsedPercent: quota.peakQuotaUsedPercent || 0,
          activeDownloadUsers: quota.activeDownloadUsers || 0,
          downloadsEnabled: quota.downloadsEnabled,
          canDownloadMore: quota.canDownloadMore,
        }
      : null,
    users: usersUsage?.users || [],
    downloadedVideos,
    streamedVideos,
  };
}

/**
 * Inverse of DAU/WAU-style engagement: enrolled students/teachers with no OTT
 * activity (watch / stream / download / daily watch) in the last N days.
 * Presets: 7 (1 week) and 15 days.
 */
export async function getInactiveOttUsers(opts = {}) {
  const rawDays = Number(opts.inactiveDays);
  const inactiveDays = rawDays === 15 ? 15 : 7;
  // Match engagement windows: WAU uses daysAgoUtc(6) for a 7-day inclusive window.
  const since = daysAgoUtc(inactiveDays - 1);
  const now = Date.now();
  const schoolFilter = opts.schoolId && mongoose.Types.ObjectId.isValid(String(opts.schoolId))
    ? new mongoose.Types.ObjectId(String(opts.schoolId))
    : null;

  const School = (await import('../models/School.js')).default;
  const OttDownload = (await import('../models/OttDownload.js')).default;
  const OttVideoView = (await import('../models/OttVideoView.js')).default;

  const studentQuery = { role: 'student', isActive: { $ne: false } };
  if (schoolFilter) {
    const { adminIdsForSchool, studentRosterFilter } = await import('../utils/accountSchool.js');
    const { adminIds } = await adminIdsForSchool(schoolFilter);
    Object.assign(studentQuery, studentRosterFilter(schoolFilter, adminIds));
  }
  const [students, teachers, schools] = await Promise.all([
    User.find(studentQuery)
      .select('fullName username email lastLogin schoolId assignedAdmin')
      .lean(),
    Teacher.find({ isActive: { $ne: false } })
      .select('fullName username email lastLogin adminId')
      .lean(),
    School.find(schoolFilter ? { _id: schoolFilter } : { isActive: { $ne: false } })
      .select('name')
      .lean(),
  ]);

  const schoolNameById = new Map(schools.map((s) => [String(s._id), s.name || 'School']));

  const adminIds = [
    ...new Set([
      ...teachers.map((t) => (t.adminId ? String(t.adminId) : '')),
      ...students.map((s) => (s.assignedAdmin ? String(s.assignedAdmin) : '')),
    ].filter(Boolean)),
  ].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const admins = adminIds.length
    ? await User.find({ _id: { $in: adminIds.map((id) => new mongoose.Types.ObjectId(id)) } })
        .select('schoolId')
        .lean()
    : [];
  const schoolByAdminId = new Map(
    admins.map((a) => [String(a._id), a.schoolId ? String(a.schoolId) : '']),
  );
  const unresolvedAdmins = [...schoolByAdminId.entries()].filter(([, sid]) => !sid).map(([id]) => id);
  if (unresolvedAdmins.length) {
    const linked = await School.find({ adminUserId: { $in: unresolvedAdmins } }).select('adminUserId').lean();
    for (const school of linked) {
      if (school.adminUserId) schoolByAdminId.set(String(school.adminUserId), String(school._id));
    }
  }

  /** @type {Map<string, { userId: string, role: string, name: string, email: string, username?: string, schoolId: string, schoolName: string, lastLoginAt: Date|null }>} */
  const roster = new Map();

  for (const s of students) {
    let sid = s.schoolId ? String(s.schoolId) : '';
    if ((!sid || (schoolFilter && sid !== String(schoolFilter))) && s.assignedAdmin) {
      const viaAdmin = schoolByAdminId.get(String(s.assignedAdmin)) || '';
      if (viaAdmin) sid = viaAdmin;
    }
    if (!sid || (schoolFilter && sid !== String(schoolFilter))) continue;
    roster.set(String(s._id), {
      userId: String(s._id),
      role: 'student',
      name: s.fullName || s.username || 'Student',
      email: s.email || '',
      username: s.username || '',
      schoolId: sid,
      schoolName: schoolNameById.get(sid) || 'School',
      lastLoginAt: s.lastLogin || null,
    });
  }

  for (const t of teachers) {
    const sid = t.adminId ? schoolByAdminId.get(String(t.adminId)) || '' : '';
    if (!sid || (schoolFilter && sid !== String(schoolFilter))) continue;
    roster.set(String(t._id), {
      userId: String(t._id),
      role: 'teacher',
      name: t.fullName || t.username || 'Teacher',
      email: t.email || '',
      username: t.username || '',
      schoolId: sid,
      schoolName: schoolNameById.get(sid) || 'School',
      lastLoginAt: t.lastLogin || null,
    });
  }

  const missingSchoolIds = [
    ...new Set(
      [...roster.values()]
        .map((r) => r.schoolId)
        .filter((id) => id && !schoolNameById.has(id) && mongoose.Types.ObjectId.isValid(id)),
    ),
  ];
  if (missingSchoolIds.length) {
    const extra = await School.find({ _id: { $in: missingSchoolIds } }).select('name').lean();
    for (const s of extra) {
      schoolNameById.set(String(s._id), s.name || 'School');
    }
    for (const row of roster.values()) {
      if (schoolNameById.has(row.schoolId)) {
        row.schoolName = schoolNameById.get(row.schoolId);
      }
    }
  }

  if (!roster.size) {
    return {
      inactiveDays,
      since: since.toISOString(),
      totalEnrolled: 0,
      inactiveCount: 0,
      users: [],
    };
  }

  const lastActiveByUser = new Map();
  const bump = (userId, at) => {
    if (!userId || !at) return;
    const uid = String(userId);
    if (!roster.has(uid)) return;
    const t = at instanceof Date ? at : new Date(at);
    if (Number.isNaN(t.getTime())) return;
    const prev = lastActiveByUser.get(uid);
    if (!prev || t > prev) lastActiveByUser.set(uid, t);
  };

  const [watchRows, streamRows, downloadRows, dailyRows] = await Promise.all([
    OttWatchProgress.aggregate([
      { $group: { _id: '$userId', at: { $max: '$lastWatchedAt' } } },
    ]),
    OttVideoView.aggregate([
      ...(schoolFilter ? [{ $match: { schoolId: schoolFilter } }] : []),
      { $group: { _id: '$userId', at: { $max: '$lastViewedAt' } } },
    ]),
    OttDownload.aggregate([
      ...(schoolFilter ? [{ $match: { schoolId: schoolFilter } }] : []),
      { $group: { _id: '$userId', at: { $max: '$createdAt' } } },
    ]),
    OttDailyActivity.aggregate([
      {
        $match: {
          watchSeconds: { $gt: 0 },
          ...(schoolFilter ? { schoolId: schoolFilter } : {}),
        },
      },
      { $group: { _id: '$userId', dayKey: { $max: '$dayKey' } } },
    ]),
  ]);

  for (const row of watchRows) bump(row._id, row.at);
  for (const row of streamRows) bump(row._id, row.at);
  for (const row of downloadRows) bump(row._id, row.at);
  for (const row of dailyRows) {
    if (!row?.dayKey) continue;
    bump(row._id, new Date(`${row.dayKey}T00:00:00.000Z`));
  }

  const users = [];
  for (const [uid, meta] of roster) {
    const lastActiveAt = lastActiveByUser.get(uid) || null;
    const isInactive = !lastActiveAt || lastActiveAt < since;
    if (!isInactive) continue;
    const daysInactive = lastActiveAt
      ? Math.floor((now - lastActiveAt.getTime()) / 86400000)
      : null;
    users.push({
      ...meta,
      lastActiveAt: lastActiveAt ? lastActiveAt.toISOString() : null,
      lastLoginAt: meta.lastLoginAt ? new Date(meta.lastLoginAt).toISOString() : null,
      daysInactive,
      neverActive: !lastActiveAt,
    });
  }

  users.sort((a, b) => {
    if (a.neverActive !== b.neverActive) return a.neverActive ? 1 : -1;
    const da = a.daysInactive ?? 0;
    const db = b.daysInactive ?? 0;
    if (db !== da) return db - da;
    return String(a.schoolName).localeCompare(String(b.schoolName))
      || String(a.name).localeCompare(String(b.name));
  });

  return {
    inactiveDays,
    since: since.toISOString(),
    totalEnrolled: roster.size,
    inactiveCount: users.length,
    users,
  };
}
