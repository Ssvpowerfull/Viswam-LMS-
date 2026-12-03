import mongoose from 'mongoose';
import { normalizeUsagePlatform } from '../utils/moduleUsagePlatform.js';
import { resolvePortalProductAccess, resolvePortalProductsForUserId } from './userProductAccessService.js';
import ModuleUsageSession from '../models/ModuleUsageSession.js';
import ModuleDailyUsage from '../models/ModuleDailyUsage.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import {
  DEFAULT_MODULE_USAGE_TIMEZONE,
  MODULE_USAGE_CLIENT_CONFIG,
  MODULE_USAGE_END_REASONS,
  MODULE_USAGE_LEASE_SECONDS,
  MODULE_USAGE_MAX_CREDIT_SECONDS,
} from '../constants/moduleUsage.js';
import { getModuleName, isTrackableModuleId } from '../constants/moduleRegistry.js';
import {
  dayKeyFor,
  formatDuration,
  normalizeTimezone,
  resolveDayRange,
  splitIntervalByDay,
} from '../utils/moduleUsageTime.js';

const DUPLICATE_KEY = 11000;

function isAbacusModule(moduleId) {
  return ['abacus', 'abacus-digital', 'abacus-physical'].includes(moduleId);
}

async function canUseAbacus(userId) {
  const user = await User.findById(userId).select('role isActive productCodes').lean();
  if (user) {
    if (user.isActive === false) return false;
    if (user.role === 'super-admin') return true;
    if (user.role === 'admin') return resolvePortalProductAccess(user.productCodes).abacus;
    return (await resolvePortalProductsForUserId(userId, user.role)).abacus;
  }
  const teacher = await Teacher.findById(userId).select('isActive').lean();
  if (!teacher || teacher.isActive === false) return false;
  return (await resolvePortalProductsForUserId(userId, 'teacher')).abacus;
}

function toObjectId(value) {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  const str = String(value);
  return mongoose.Types.ObjectId.isValid(str) ? new mongoose.Types.ObjectId(str) : null;
}

function cleanToken(value, max = 120) {
  return String(value ?? '')
    .trim()
    .slice(0, max);
}

function normalizeEndReason(reason) {
  const value = cleanToken(reason, 40);
  return MODULE_USAGE_END_REASONS.includes(value) ? value : 'manual';
}

/**
 * Reporting scope for a user. Never taken from the request body — always
 * re-resolved from the verified JWT's user id.
 */
export async function resolveUserScope(userId) {
  const id = toObjectId(userId);
  if (!id) return null;
  const user = await User.findById(id)
    .select('role schoolId assignedAdmin fullName username email schoolName')
    .lean();
  if (user) {
    let adminId = null;
    if (user.role === 'admin') adminId = user._id;
    else if (user.assignedAdmin) adminId = user.assignedAdmin;

    let schoolId = user.schoolId || null;
    if (!schoolId && (user.role === 'student' || user.assignedAdmin)) {
      const { resolveSchoolForStudent } = await import('../utils/studentOttAccess.js');
      const { rememberStudentSchool } = await import('../utils/accountSchool.js');
      const school = await resolveSchoolForStudent(user);
      schoolId = school?._id || null;
      if (schoolId && user.role === 'student') rememberStudentSchool(user._id, schoolId);
    } else if (!schoolId && user.role === 'admin') {
      const { findSchoolForAdminId } = await import('../utils/accountSchool.js');
      const school = await findSchoolForAdminId(user._id);
      schoolId = school?._id || null;
    }

    return {
      userId: user._id,
      userRole: user.role || '',
      schoolId,
      adminId: adminId || null,
      fullName: user.fullName || '',
      username: user.username || '',
      email: user.email || '',
    };
  }

  const teacher = await Teacher.findById(id)
    .select('adminId fullName username email isActive')
    .lean();
  if (!teacher || teacher.isActive === false) return null;
  const { findSchoolForAdminId } = await import('../utils/accountSchool.js');
  const school = await findSchoolForAdminId(teacher.adminId);
  return {
    userId: teacher._id,
    userRole: 'teacher',
    schoolId: school?._id || null,
    adminId: teacher.adminId || null,
    fullName: teacher.fullName || '',
    username: teacher.username || '',
    email: teacher.email || '',
  };
}

/** Timezone for a user's reports; school profile wins when it declares one. */
export async function resolveReportingTimezone(scope, requested) {
  if (requested) return normalizeTimezone(requested);
  try {
    if (scope?.schoolId) {
      const School = (await import('../models/School.js')).default;
      const school = await School.findById(scope.schoolId).select('timezone').lean();
      if (school?.timezone) return normalizeTimezone(school.timezone);
    }
  } catch {
    /* school profile is optional */
  }
  return DEFAULT_MODULE_USAGE_TIMEZONE;
}

function sessionKeyFor({ userId, moduleId, clientId, tabId, idempotencyKey }) {
  return [String(userId), moduleId, clientId || '-', tabId || '-', idempotencyKey || '-'].join(':');
}

/**
 * Credit `seconds` of active time for `[from, to)`, splitting across local
 * midnight so each calendar day gets the seconds it actually earned.
 */
async function creditDailyUsage(session, from, to, seconds, opts = {}) {
  const segments = splitIntervalByDay(from, to, session.timezone, seconds);
  const countOnly = opts.countSession && !segments.length;
  if (!segments.length && !countOnly) return;

  const base = {
    schoolId: session.schoolId || null,
    adminId: session.adminId || null,
    userRole: session.userRole || '',
    moduleName: session.moduleName || getModuleName(session.moduleId),
    timezone: session.timezone || DEFAULT_MODULE_USAGE_TIMEZONE,
  };

  // A zero-second credit still has to register the session against its start day.
  const targets = segments.length
    ? segments
    : [{ dayKey: session.dayKey, seconds: 0, from: new Date(from), to: new Date(to) }];

  await Promise.all(
    targets.map((segment, index) => {
      const inc = {};
      if (segment.seconds > 0) {
        inc.totalActiveSeconds = segment.seconds;
        inc[`platformSeconds.${normalizeUsagePlatform(session.clientPlatform)}`] = segment.seconds;
      }
      // A session counts once, against the day it started on.
      if (opts.countSession && index === 0) inc.sessionCount = 1;
      const update = {
        $set: { ...base, lastEndedAt: segment.to },
        $setOnInsert: { firstStartedAt: segment.from },
      };
      if (Object.keys(inc).length) update.$inc = inc;
      return ModuleDailyUsage.findOneAndUpdate(
        { userId: session.userId, moduleId: session.moduleId, dayKey: segment.dayKey },
        update,
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
    }),
  );
}

/** Authoritative accumulated seconds for a user + module on a calendar day. */
async function dailyTotalSeconds(userId, moduleId, dayKey) {
  const row = await ModuleDailyUsage.findOne({ userId, moduleId, dayKey })
    .select('totalActiveSeconds')
    .lean();
  return Math.max(0, Number(row?.totalActiveSeconds) || 0);
}

function leaseCutoff(now = new Date()) {
  return new Date(now.getTime() - MODULE_USAGE_LEASE_SECONDS * 1000);
}

/**
 * Close one session, crediting only the bounded interval since its last valid
 * heartbeat. Compare-and-swap on `lastHeartbeatAt` + `status` makes repeated
 * calls (double end, sweeper racing a beacon) safe: the loser credits nothing.
 */
async function closeSession(
  session,
  { now = new Date(), endReason = 'manual', status = 'ended', maxCreditSeconds } = {},
) {
  let cap = Number.isFinite(maxCreditSeconds) ? maxCreditSeconds : MODULE_USAGE_MAX_CREDIT_SECONDS;
  if (isAbacusModule(session.moduleId) && !(await canUseAbacus(session.userId))) cap = 0;
  const prevAt = new Date(session.lastHeartbeatAt);
  const elapsed = Math.floor((now.getTime() - prevAt.getTime()) / 1000);
  const credited = Math.max(0, Math.min(cap, elapsed));
  const creditedUntil = new Date(prevAt.getTime() + credited * 1000);

  const claimed = await ModuleUsageSession.findOneAndUpdate(
    { _id: session._id, status: 'active', lastHeartbeatAt: prevAt },
    {
      $set: {
        status,
        endReason: normalizeEndReason(endReason),
        endedAt: now,
        lastHeartbeatAt: creditedUntil,
      },
      $inc: { activeSeconds: credited },
    },
    { new: true },
  );

  if (!claimed) return { credited: 0, session: null };
  if (credited > 0) {
    await creditDailyUsage(claimed.toObject ? claimed.toObject() : claimed, prevAt, creditedUntil, credited);
  }
  return { credited, session: claimed };
}

/** Lazily expire any stale-lease sessions for this user (optionally one module). */
async function expireStaleSessionsForUser(userId, moduleId, now = new Date()) {
  const filter = { userId, status: 'active', lastHeartbeatAt: { $lt: leaseCutoff(now) } };
  if (moduleId) filter.moduleId = moduleId;
  const stale = await ModuleUsageSession.find(filter).limit(50).lean();
  for (const session of stale) {
    // Credit through the last valid heartbeat only — never the offline gap.
    await closeSession(session, {
      now: new Date(session.lastHeartbeatAt),
      endReason: 'heartbeat-timeout',
      status: 'expired',
      maxCreditSeconds: 0,
    });
  }
  return stale.length;
}

function startResponse({ session, dailySeconds, owned, ownerTabId }) {
  return {
    sessionId: String(session._id),
    moduleId: session.moduleId,
    moduleName: session.moduleName,
    status: session.status,
    owned,
    ownerTabId: ownerTabId ?? session.tabId ?? '',
    startedAt: session.startedAt,
    dayKey: session.dayKey,
    timezone: session.timezone,
    serverTime: new Date().toISOString(),
    sessionActiveSeconds: Math.max(0, Number(session.activeSeconds) || 0),
    dailyActiveSeconds: dailySeconds,
    dailyFormattedDuration: formatDuration(dailySeconds),
    ...MODULE_USAGE_CLIENT_CONFIG,
  };
}

/**
 * Begin (or re-attach to) a tracking session.
 *
 * - Same `idempotencyKey` -> the existing row, no extra `sessionCount`.
 * - Another live tab owns this module -> `owned: false` plus current totals,
 *   so the caller can show elapsed time without creating billable overlap.
 */
export async function startModuleUsageSession({
  userId,
  moduleId,
  clientId,
  clientPlatform,
  tabId,
  idempotencyKey,
  timezone,
}) {
  const id = cleanToken(moduleId, 60);
  if (!isTrackableModuleId(id)) {
    const err = new Error(`Unknown moduleId: ${id || '(empty)'}`);
    err.statusCode = 400;
    err.code = 'UNKNOWN_MODULE';
    throw err;
  }

  const scope = await resolveUserScope(userId);
  if (!scope) {
    const err = new Error('User not found');
    err.statusCode = 401;
    throw err;
  }

  if (isAbacusModule(id) && !(await canUseAbacus(scope.userId))) {
    const err = new Error('Abacus access not enabled for this account or school');
    err.statusCode = 403;
    err.code = 'ABACUS_ACCESS_DENIED';
    throw err;
  }

  const now = new Date();
  const tz = await resolveReportingTimezone(scope, timezone);
  const client = cleanToken(clientId);
  const tab = cleanToken(tabId);
  const idem = cleanToken(idempotencyKey);
  const key = sessionKeyFor({
    userId: scope.userId,
    moduleId: id,
    clientId: client,
    tabId: tab,
    idempotencyKey: idem,
  });

  // Retry of the exact same start -> return what already exists.
  const existingByKey = await ModuleUsageSession.findOne({ sessionKey: key }).lean();
  if (existingByKey) {
    if (existingByKey.status === 'active') {
      return startResponse({
        session: existingByKey,
        dailySeconds: await dailyTotalSeconds(scope.userId, id, existingByKey.dayKey),
        owned: true,
      });
    }
    // The key was already used and closed; the caller must mint a new key.
    const err = new Error('This tracking session has already ended.');
    err.statusCode = 409;
    err.code = 'SESSION_ALREADY_ENDED';
    throw err;
  }

  await expireStaleSessionsForUser(scope.userId, null, now);

  // One tab is in one module at a time: retire this tab's other modules.
  const siblings = await ModuleUsageSession.find({
    userId: scope.userId,
    clientId: client,
    tabId: tab,
    status: 'active',
    moduleId: { $ne: id },
  }).lean();
  for (const sibling of siblings) {
    await closeSession(sibling, { now, endReason: 'superseded' });
  }

  const dayKey = dayKeyFor(now, tz);
  const doc = {
    userId: scope.userId,
    schoolId: scope.schoolId,
    adminId: scope.adminId,
    userRole: scope.userRole,
    moduleId: id,
    moduleName: getModuleName(id),
    clientPlatform: normalizeUsagePlatform(clientPlatform),
    clientId: client,
    tabId: tab,
    sessionKey: key,
    idempotencyKey: idem,
    startedAt: now,
    lastHeartbeatAt: now,
    lastSeq: 0,
    activeSeconds: 0,
    status: 'active',
    dayKey,
    timezone: tz,
  };

  try {
    const created = await ModuleUsageSession.create(doc);
    await creditDailyUsage(created.toObject(), now, now, 0, { countSession: true });
    return startResponse({
      session: created.toObject(),
      dailySeconds: await dailyTotalSeconds(scope.userId, id, dayKey),
      owned: true,
    });
  } catch (err) {
    if (err?.code !== DUPLICATE_KEY) throw err;
    // Another tab won the unique `{userId, moduleId, status: active}` index.
    const owner = await ModuleUsageSession.findOne({
      userId: scope.userId,
      moduleId: id,
      status: 'active',
    }).lean();
    if (!owner) throw err;
    return startResponse({
      session: owner,
      dailySeconds: await dailyTotalSeconds(scope.userId, id, owner.dayKey),
      owned: String(owner.tabId || '') === tab && String(owner.clientId || '') === client,
      ownerTabId: owner.tabId || '',
    });
  }
}

function heartbeatResponse(session, dailySeconds, extra = {}) {
  return {
    sessionId: String(session._id),
    moduleId: session.moduleId,
    moduleName: session.moduleName,
    status: session.status,
    dayKey: session.dayKey,
    timezone: session.timezone,
    serverTime: new Date().toISOString(),
    sessionActiveSeconds: Math.max(0, Number(session.activeSeconds) || 0),
    dailyActiveSeconds: dailySeconds,
    dailyFormattedDuration: formatDuration(dailySeconds),
    ...MODULE_USAGE_CLIENT_CONFIG,
    ...extra,
  };
}

/**
 * Credit the bounded interval since the previous accepted heartbeat.
 *
 * `seq` must strictly increase and `lastHeartbeatAt` must still match what we
 * read — so replays, reorders and concurrent duplicates credit nothing.
 */
export async function heartbeatModuleUsageSession({ userId, sessionId, tabId, seq, active = true }) {
  const uid = toObjectId(userId);
  const sid = toObjectId(sessionId);
  if (!uid || !sid) {
    const err = new Error('Invalid session');
    err.statusCode = 400;
    throw err;
  }

  const session = await ModuleUsageSession.findOne({ _id: sid, userId: uid }).lean();
  if (!session) {
    const err = new Error('Tracking session not found');
    err.statusCode = 404;
    err.code = 'SESSION_NOT_FOUND';
    throw err;
  }

  const now = new Date();
  const tab = cleanToken(tabId);

  if (session.status === 'active' && isAbacusModule(session.moduleId) && !(await canUseAbacus(session.userId))) {
    await closeSession(session, { now: new Date(session.lastHeartbeatAt), endReason: 'manual', maxCreditSeconds: 0 });
    const closed = (await ModuleUsageSession.findById(sid).lean()) || session;
    return heartbeatResponse(closed, await dailyTotalSeconds(session.userId, session.moduleId, session.dayKey), { accepted: false, reason: 'access-revoked' });
  }

  if (session.status !== 'active') {
    return heartbeatResponse(
      session,
      await dailyTotalSeconds(session.userId, session.moduleId, session.dayKey),
      { accepted: false, reason: 'session-not-active' },
    );
  }

  // Only the owning tab may bill time.
  if (tab && String(session.tabId || '') && tab !== String(session.tabId)) {
    return heartbeatResponse(
      session,
      await dailyTotalSeconds(session.userId, session.moduleId, session.dayKey),
      { accepted: false, reason: 'not-session-owner', ownerTabId: session.tabId || '' },
    );
  }

  // Lease already blown: close it at the last valid heartbeat, credit nothing.
  if (new Date(session.lastHeartbeatAt) < leaseCutoff(now)) {
    await closeSession(session, {
      now: new Date(session.lastHeartbeatAt),
      endReason: 'heartbeat-timeout',
      status: 'expired',
      maxCreditSeconds: 0,
    });
    const refreshed = (await ModuleUsageSession.findById(sid).lean()) || session;
    return heartbeatResponse(
      refreshed,
      await dailyTotalSeconds(session.userId, session.moduleId, session.dayKey),
      { accepted: false, reason: 'lease-expired' },
    );
  }

  const nextSeq = Number.isFinite(Number(seq)) ? Math.floor(Number(seq)) : Number(session.lastSeq) + 1;
  const prevAt = new Date(session.lastHeartbeatAt);
  const elapsed = Math.floor((now.getTime() - prevAt.getTime()) / 1000);
  // Bounded: a tab that was offline for 10 minutes still credits at most one interval.
  const credited = active ? Math.max(0, Math.min(MODULE_USAGE_MAX_CREDIT_SECONDS, elapsed)) : 0;
  const creditedUntil = new Date(prevAt.getTime() + credited * 1000);

  const claimed = await ModuleUsageSession.findOneAndUpdate(
    {
      _id: sid,
      userId: uid,
      status: 'active',
      lastHeartbeatAt: prevAt,
      lastSeq: { $lt: nextSeq },
    },
    {
      $set: { lastHeartbeatAt: active ? now : creditedUntil, lastSeq: nextSeq },
      $inc: { activeSeconds: credited },
    },
    { new: true },
  );

  if (!claimed) {
    // Stale seq, replay, or a concurrent heartbeat already claimed this interval.
    const current = (await ModuleUsageSession.findById(sid).lean()) || session;
    return heartbeatResponse(
      current,
      await dailyTotalSeconds(current.userId, current.moduleId, current.dayKey),
      { accepted: false, reason: 'stale-or-duplicate' },
    );
  }

  if (credited > 0) {
    await creditDailyUsage(claimed.toObject(), prevAt, creditedUntil, credited);
  }

  return heartbeatResponse(
    claimed.toObject(),
    await dailyTotalSeconds(claimed.userId, claimed.moduleId, claimed.dayKey),
    { accepted: true, creditedSeconds: credited },
  );
}

/** Idempotent stop. A second call credits nothing and returns the same totals. */
export async function endModuleUsageSession({ userId, sessionId, tabId, endReason = 'manual' }) {
  const uid = toObjectId(userId);
  const sid = toObjectId(sessionId);
  if (!uid || !sid) {
    const err = new Error('Invalid session');
    err.statusCode = 400;
    throw err;
  }

  const session = await ModuleUsageSession.findOne({ _id: sid, userId: uid }).lean();
  if (!session) {
    const err = new Error('Tracking session not found');
    err.statusCode = 404;
    err.code = 'SESSION_NOT_FOUND';
    throw err;
  }

  const tab = cleanToken(tabId);
  const foreignTab = tab && String(session.tabId || '') && tab !== String(session.tabId);

  let credited = 0;
  if (session.status === 'active' && !foreignTab) {
    ({ credited } = await closeSession(session, { now: new Date(), endReason }));
  }

  const current = (await ModuleUsageSession.findById(sid).lean()) || session;
  const dailySeconds = await dailyTotalSeconds(current.userId, current.moduleId, current.dayKey);
  return {
    sessionId: String(current._id),
    moduleId: current.moduleId,
    moduleName: current.moduleName,
    status: current.status,
    endReason: current.endReason,
    endedAt: current.endedAt,
    dayKey: current.dayKey,
    timezone: current.timezone,
    serverTime: new Date().toISOString(),
    creditedSeconds: credited,
    sessionActiveSeconds: Math.max(0, Number(current.activeSeconds) || 0),
    dailyActiveSeconds: dailySeconds,
    dailyFormattedDuration: formatDuration(dailySeconds),
  };
}

/** Close every open session for a user (logout / superseded login). */
export async function endAllModuleUsageSessionsForUser(userId, endReason = 'logout') {
  const uid = toObjectId(userId);
  if (!uid) return { ended: 0, creditedSeconds: 0 };
  const open = await ModuleUsageSession.find({ userId: uid, status: 'active' }).lean();
  let creditedSeconds = 0;
  let ended = 0;
  for (const session of open) {
    const result = await closeSession(session, { now: new Date(), endReason });
    if (result.session) {
      ended += 1;
      creditedSeconds += result.credited;
    }
  }
  return { ended, creditedSeconds };
}

/**
 * Backend sweeper: expire sessions whose heartbeat lease ran out, crediting
 * only through the last valid heartbeat.
 */
export async function sweepStaleModuleUsageSessions({ limit = 500, now = new Date() } = {}) {
  const stale = await ModuleUsageSession.find({
    status: 'active',
    lastHeartbeatAt: { $lt: leaseCutoff(now) },
  })
    .limit(limit)
    .lean();

  let expired = 0;
  for (const session of stale) {
    const result = await closeSession(session, {
      now: new Date(session.lastHeartbeatAt),
      endReason: 'heartbeat-timeout',
      status: 'expired',
      maxCreditSeconds: 0,
    });
    if (result.session) expired += 1;
  }
  return { scanned: stale.length, expired };
}

export function buildModuleRow(row, totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(row.totalActiveSeconds) || 0));
  return {
    moduleId: row.moduleId,
    moduleName: row.moduleName || getModuleName(row.moduleId),
    totalActiveSeconds: seconds,
    totalActiveMinutes: Math.round(seconds / 60),
    formattedDuration: formatDuration(seconds),
    sessionCount: Math.max(0, Number(row.sessionCount) || 0),
    percentageOfTrackedTime:
      totalSeconds > 0 ? Number(((seconds / totalSeconds) * 100).toFixed(1)) : 0,
  };
}

/** Grouped module totals for one user across a dayKey range. */
export async function getUserModuleUsageRange({ userId, from, to, timezone }) {
  const uid = toObjectId(userId);
  if (!uid) return null;
  const scope = await resolveUserScope(uid);
  const tz = await resolveReportingTimezone(scope, timezone);
  const range = resolveDayRange(from, to, tz);

  const rows = await ModuleDailyUsage.aggregate([
    { $match: { userId: uid, dayKey: { $gte: range.from, $lte: range.to } } },
    {
      $group: {
        _id: '$moduleId',
        moduleName: { $last: '$moduleName' },
        totalActiveSeconds: { $sum: '$totalActiveSeconds' },
        sessionCount: { $sum: '$sessionCount' },
      },
    },
    { $sort: { totalActiveSeconds: -1 } },
  ]);

  const normalized = rows.map((r) => ({
    moduleId: r._id,
    moduleName: r.moduleName,
    totalActiveSeconds: r.totalActiveSeconds,
    sessionCount: r.sessionCount,
  }));
  const totalActiveSeconds = normalized.reduce(
    (sum, r) => sum + (Number(r.totalActiveSeconds) || 0),
    0,
  );

  return {
    from: range.from,
    to: range.to,
    timezone: tz,
    totalActiveSeconds,
    totalActiveMinutes: Math.round(totalActiveSeconds / 60),
    formattedDuration: formatDuration(totalActiveSeconds),
    modules: normalized.map((r) => buildModuleRow(r, totalActiveSeconds)),
    mostUsedModule: normalized.length ? buildModuleRow(normalized[0], totalActiveSeconds) : null,
  };
}

/** Today's totals for one user, in their reporting timezone. */
export async function getUserModuleUsageToday({ userId, timezone }) {
  const scope = await resolveUserScope(userId);
  const tz = await resolveReportingTimezone(scope, timezone);
  const today = dayKeyFor(new Date(), tz);
  return getUserModuleUsageRange({ userId, from: today, to: today, timezone: tz });
}
