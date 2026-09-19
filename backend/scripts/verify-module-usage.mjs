/**
 * Executable verification for module-wise active-usage tracking.
 *
 * Two layers:
 *  1. Offline checks (no database): registry parity between backend and
 *     client, route resolution, midnight splitting, duration formatting.
 *  2. Database checks: the full start/heartbeat/end protocol, duplicate and
 *     concurrency handling, idle/lease expiry, midnight rollover, range
 *     grouping, aggregate reconciliation, and super-admin authorization.
 *
 * The database layer runs against a SCRATCH DATABASE on the configured
 * cluster (`<db>_module_usage_verify`), which it drops when it finishes — no
 * production collection is read or written.
 *
 * Usage:
 *   node scripts/verify-module-usage.mjs            # offline + database
 *   node scripts/verify-module-usage.mjs --offline  # offline checks only
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';

import {
  LMS_MODULE_IDS,
  getModuleName,
  isTrackableModuleId,
  resolveModuleForPath,
} from '../constants/moduleRegistry.js';
import {
  MODULE_USAGE_IDLE_THRESHOLD_SECONDS,
  MODULE_USAGE_LEASE_SECONDS,
  MODULE_USAGE_MAX_CREDIT_SECONDS,
} from '../constants/moduleUsage.js';
import {
  dayKeyFor,
  formatDuration,
  nextLocalMidnight,
  splitIntervalByDay,
} from '../utils/moduleUsageTime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OFFLINE_ONLY = process.argv.includes('--offline');
const TZ = 'Asia/Kolkata';

let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

// ---------------------------------------------------------------- offline

function verifyRegistryParity() {
  section('Module registry');
  const clientPath = path.join(__dirname, '../../client/src/lib/module-registry.ts');
  let clientIds = null;
  try {
    const source = fs.readFileSync(clientPath, 'utf8');
    clientIds = [...source.matchAll(/^\s{4}id:\s*"([^"]+)",/gm)].map((m) => m[1]);
  } catch {
    clientIds = null;
  }

  if (!clientIds) {
    check('client registry readable', false, `could not read ${clientPath}`);
    return;
  }

  check(
    'backend and client module ids match',
    JSON.stringify(clientIds) === JSON.stringify(LMS_MODULE_IDS),
    `backend=${LMS_MODULE_IDS.join(',')} client=${clientIds.join(',')}`,
  );
}

function verifyRouteResolution() {
  section('Route → module resolution');
  const cases = [
    ['/abacus/practice', 'abacus-digital'],
    ['/student/abacus/practice/digital', 'abacus-digital'],
    ['/student/abacus/practice/physical', 'abacus-physical'],
    ['/teacher/abacus/practice/physical', 'abacus-physical'],
    ['/abacus/physical-practice', 'abacus-physical'],
    ['/teacher/abacus/reports', 'abacus'],
    ['/admin/abacus/videos', 'abacus'],
    ['/abacus', 'abacus'],
    ['/teacher/dashboard?tab=content', 'learning-paths'],
    ['/teacher/dashboard?tab=ott', 'edu-ott'],
    ['/admin/dashboard?tab=eduott', 'edu-ott'],
    ['/admin/dashboard?tab=timetable', 'timetable'],
    ['/admin/omr', 'omr'],
    ['/student/omr', 'omr'],
    ['/teacher/content', 'learning-paths'],
    ['/tv/ott', 'edu-ott'],
    ['/student/ott', 'edu-ott'],
    ['/student/watch/abc', 'edu-ott'],
    ['/student/exams', 'exams'],
    ['/student/learn', 'learning-paths'],
    ['/admin/paths', 'learning-paths'],
    ['/teacher/periods', 'periods'],
    ['/student/subject/1', 'subjects'],
    ['/vishwam-edu-content', 'vishwam-edu'],
    ['/student/daily-dose/word', 'daily-dose'],
    ['/teacher/omr-leaderboard', 'omr'],
    ['/student-exams', 'exams'],
    ['/learning-paths', 'learning-paths'],
    ['/admin/timetable', 'timetable'],
    ['/student/periods', 'periods'],
    ['/teacher/subject/42?tab=videos', 'subjects'],
    ['/quiz/9', 'practice-tests'],
  ];
  for (const [route, expected] of cases) {
    const resolved = resolveModuleForPath(route);
    check(`${route} → ${expected}`, resolved?.id === expected, `got ${resolved?.id ?? 'null'}`);
  }

  for (const route of ['/dashboard', '/profile', '/super-admin/dashboard', '/teacher/dashboard', '/admin/dashboard?tab=overview', '/nope', '']) {
    check(`${route || '(empty)'} is untracked`, resolveModuleForPath(route) === null);
  }

  check('unknown moduleId rejected', isTrackableModuleId('made-up') === false);
  check('known moduleId accepted', isTrackableModuleId('abacus') === true);
  check('display name snapshot', getModuleName('edu-ott') === 'Vishwam OTT');
}

function verifyMidnightSplitting() {
  section('Midnight splitting and formatting');
  const midnight = nextLocalMidnight(new Date('2026-08-31T10:00:00Z'), TZ);
  const from = new Date(midnight.getTime() - 30_000);
  const to = new Date(midnight.getTime() + 15_000);
  const segments = splitIntervalByDay(from, to, TZ, 45);

  check('interval splits into two days', segments.length === 2, JSON.stringify(segments));
  check(
    'seconds sum back to the credit',
    segments.reduce((sum, s) => sum + s.seconds, 0) === 45,
  );
  check(
    'day keys are consecutive',
    segments.length === 2 && segments[0].dayKey < segments[1].dayKey,
    JSON.stringify(segments.map((s) => s.dayKey)),
  );

  const same = splitIntervalByDay(
    new Date('2026-08-31T06:00:00Z'),
    new Date('2026-08-31T06:00:30Z'),
    TZ,
    30,
  );
  check('same-day interval stays in one bucket', same.length === 1 && same[0].seconds === 30);
  check('zero credit yields no segments', splitIntervalByDay(from, to, TZ, 0).length === 0);

  check('3h 00m', formatDuration(10800) === '3h 00m');
  check('1h 35m', formatDuration(5700) === '1h 35m');
  check('2h 10m', formatDuration(7800) === '2h 10m');
  check('45m', formatDuration(2700) === '45m');
  check('negative clamps to 0s', formatDuration(-99) === '0s');
}

// --------------------------------------------------------------- database

function scratchUri() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) return null;
  const [base, query] = uri.split('?');
  const withoutDb = base.replace(/\/[^/]*$/, '');
  const scratch = `${withoutDb}/module_usage_verify`;
  return query ? `${scratch}?${query}` : scratch;
}

async function runDatabaseChecks() {
  const uri = scratchUri();
  if (!uri) {
    section('Database checks');
    check('MONGO_URI configured', false, 'set MONGO_URI to run the database layer');
    return;
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  const dbName = mongoose.connection.db.databaseName;
  console.log(`\nConnected to scratch database: ${dbName}`);
  if (!dbName.includes('module_usage_verify')) {
    throw new Error(`Refusing to run against "${dbName}" — expected the scratch database`);
  }

  const User = (await import('../models/User.js')).default;
  const School = (await import('../models/School.js')).default;
  const ModuleUsageSession = (await import('../models/ModuleUsageSession.js')).default;
  const ModuleDailyUsage = (await import('../models/ModuleDailyUsage.js')).default;
  const service = await import('../services/moduleUsageService.js');
  const superAdmin = await import('../controllers/superAdminModuleUsageController.js');
  const { requireSuperAdminModule } = await import('../utils/superAdminModules.js');

  await Promise.all([
    ModuleUsageSession.syncIndexes(),
    ModuleDailyUsage.syncIndexes(),
  ]);

  const school = await School.create({ name: 'Verify School', schoolCode: 'VERIFY1' });
  const user = await User.create({
    username: `module-usage-verify-${Date.now()}`,
    password: 'x'.repeat(20),
    fullName: 'Module Usage Verify',
    role: 'student',
    schoolId: school._id,
  });
  const userId = user._id;
  const clientId = 'client-verify';
  const today = dayKeyFor(new Date(), TZ);

  const reset = async () => {
    await ModuleUsageSession.deleteMany({ userId });
    await ModuleDailyUsage.deleteMany({ userId });
  };

  const dailySeconds = async (moduleId, dayKey = today) => {
    const row = await ModuleDailyUsage.findOne({ userId, moduleId, dayKey }).lean();
    return Number(row?.totalActiveSeconds) || 0;
  };

  const start = (opts) =>
    service.startModuleUsageSession({
      userId,
      clientId,
      timezone: TZ,
      ...opts,
    });

  /** Rewind a session's clock — equivalent to that much wall time passing. */
  const rewind = (sessionId, seconds) =>
    ModuleUsageSession.findByIdAndUpdate(sessionId, [
      { $set: { lastHeartbeatAt: { $subtract: ['$lastHeartbeatAt', seconds * 1000] } } },
    ]);

  // ---- start → heartbeat → end
  section('Protocol: start → heartbeat → end');
  await reset();
  {
    const started = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'k1' });
    check('start returns a session', Boolean(started.sessionId));
    check('start reports ownership', started.owned === true);
    check('start returns heartbeat interval', started.heartbeatSeconds > 0);
    check('start returns server time', Boolean(started.serverTime));
    check('start creates a daily row', (await ModuleDailyUsage.countDocuments({ userId })) === 1);

    await rewind(started.sessionId, 30);
    const beat = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: started.sessionId,
      tabId: 'tab-a',
      seq: 1,
    });
    check('heartbeat accepted', beat.accepted === true);
    check('heartbeat credits ~30s', beat.creditedSeconds === 30, `got ${beat.creditedSeconds}`);
    check('daily total is authoritative', beat.dailyActiveSeconds === 30);

    await rewind(started.sessionId, 10);
    const ended = await service.endModuleUsageSession({
      userId,
      sessionId: started.sessionId,
      tabId: 'tab-a',
      endReason: 'navigation',
    });
    check('end credits the final interval', ended.creditedSeconds === 10, `got ${ended.creditedSeconds}`);
    check('end marks the session ended', ended.status === 'ended');
    check('end reason recorded', ended.endReason === 'navigation');
    check('total is 40s', ended.dailyActiveSeconds === 40, `got ${ended.dailyActiveSeconds}`);
    check('session count is 1', (await ModuleDailyUsage.findOne({ userId }).lean()).sessionCount === 1);
  }

  // ---- duplicate start
  section('Duplicate start (retry with the same idempotency key)');
  await reset();
  {
    const first = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'dup' });
    const second = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'dup' });
    check('same session returned', first.sessionId === second.sessionId);
    check('only one session row', (await ModuleUsageSession.countDocuments({ userId })) === 1);
    check(
      'sessionCount not incremented twice',
      (await ModuleDailyUsage.findOne({ userId }).lean()).sessionCount === 1,
    );
  }

  // ---- React remount / Strict Mode equivalent
  section('React remount / Strict Mode equivalent (new key, same tab)');
  {
    const remount = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'dup-2' });
    check('remount reattaches, does not duplicate', remount.owned === true);
    check(
      'still a single active session for the module',
      (await ModuleUsageSession.countDocuments({ userId, moduleId: 'abacus', status: 'active' })) === 1,
    );
    check(
      'sessionCount unchanged by the remount',
      (await ModuleDailyUsage.findOne({ userId, moduleId: 'abacus' }).lean()).sessionCount === 1,
    );
  }

  // ---- duplicate heartbeat
  section('Duplicate / stale heartbeat');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'hb' });
    await rewind(s.sessionId, 20);
    const first = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      seq: 1,
    });
    const replay = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      seq: 1,
    });
    check('first heartbeat credited', first.creditedSeconds === 20, `got ${first.creditedSeconds}`);
    check('replayed seq rejected', replay.accepted === false && replay.reason === 'stale-or-duplicate');
    check('no double credit', replay.dailyActiveSeconds === 20, `got ${replay.dailyActiveSeconds}`);

    const older = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      seq: 0,
    });
    check('reordered (lower) seq rejected', older.accepted === false);
    check('total still 20s', await dailySeconds('abacus') === 20);
  }

  // ---- unauthorized heartbeat from a foreign tab
  section('Heartbeat from a non-owner tab');
  {
    const active = await ModuleUsageSession.findOne({ userId, status: 'active' }).lean();
    const foreign = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: active._id,
      tabId: 'tab-intruder',
      seq: 99,
    });
    check('foreign tab rejected', foreign.accepted === false && foreign.reason === 'not-session-owner');
    check('no credit from the foreign tab', await dailySeconds('abacus') === 20);
  }

  // ---- hidden tab
  section('Hidden tab (active: false)');
  {
    const active = await ModuleUsageSession.findOne({ userId, status: 'active' }).lean();
    await rewind(active._id, 30);
    const hidden = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: active._id,
      tabId: 'tab-a',
      seq: 5,
      active: false,
    });
    check('hidden heartbeat credits nothing', hidden.creditedSeconds === 0);
    check('total unchanged at 20s', hidden.dailyActiveSeconds === 20, `got ${hidden.dailyActiveSeconds}`);
  }

  // ---- duplicate end
  section('Duplicate end');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'end' });
    await rewind(s.sessionId, 15);
    const first = await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'navigation',
    });
    const again = await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'navigation',
    });
    check('first end credits 15s', first.creditedSeconds === 15, `got ${first.creditedSeconds}`);
    check('second end credits nothing', again.creditedSeconds === 0);
    check('total stays 15s', again.dailyActiveSeconds === 15, `got ${again.dailyActiveSeconds}`);
  }

  // ---- two tabs, same module
  section('Two tabs in the same module');
  await reset();
  {
    const a = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'two-a' });
    const b = await start({ moduleId: 'abacus', tabId: 'tab-b', idempotencyKey: 'two-b' });
    check('first tab owns the module', a.owned === true);
    check('second tab is told it does not own it', b.owned === false);
    check('second tab learns the owner', b.ownerTabId === 'tab-a');
    check('same session id reported', a.sessionId === b.sessionId);
    check(
      'only one active session exists',
      (await ModuleUsageSession.countDocuments({ userId, moduleId: 'abacus', status: 'active' })) === 1,
    );
    check(
      'duration is not doubled',
      (await ModuleDailyUsage.findOne({ userId, moduleId: 'abacus' }).lean()).sessionCount === 1,
    );
  }

  // ---- concurrent starts race
  section('Concurrent starts (race on the unique index)');
  await reset();
  {
    const results = await Promise.all([
      start({ moduleId: 'omr', tabId: 'race-1', idempotencyKey: 'r1' }),
      start({ moduleId: 'omr', tabId: 'race-2', idempotencyKey: 'r2' }),
      start({ moduleId: 'omr', tabId: 'race-3', idempotencyKey: 'r3' }),
    ]);
    const owners = results.filter((r) => r.owned).length;
    check('exactly one tab wins', owners === 1, `owners=${owners}`);
    check(
      'exactly one active session',
      (await ModuleUsageSession.countDocuments({ userId, moduleId: 'omr', status: 'active' })) === 1,
    );
  }

  // ---- two tabs, different modules
  section('Two tabs in different modules');
  await reset();
  {
    await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'm1' });
    const other = await start({ moduleId: 'edu-ott', tabId: 'tab-b', idempotencyKey: 'm2' });
    check('both tabs track', other.owned === true);
    check(
      'two active sessions across modules',
      (await ModuleUsageSession.countDocuments({ userId, status: 'active' })) === 2,
    );
  }

  // ---- one tab moving between modules
  section('Navigation: one tab moving to another module');
  await reset();
  {
    const first = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'n1' });
    await rewind(first.sessionId, 12);
    await start({ moduleId: 'exams', tabId: 'tab-a', idempotencyKey: 'n2' });
    const previous = await ModuleUsageSession.findById(first.sessionId).lean();
    check('previous module session closed', previous.status === 'ended');
    check('closed as superseded', previous.endReason === 'superseded');
    check('previous module credited 12s', await dailySeconds('abacus') === 12);
    check(
      'only the new module is active',
      (await ModuleUsageSession.countDocuments({ userId, status: 'active' })) === 1,
    );
  }

  // ---- network interruption / long offline gap
  section('Network interruption (long gap before the next heartbeat)');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'net' });
    // Still inside the lease, but 80s of wall clock went by unreported.
    await rewind(s.sessionId, MODULE_USAGE_LEASE_SECONDS - 10);
    const beat = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      seq: 1,
    });
    check(
      'credit capped at the heartbeat ceiling',
      beat.creditedSeconds === MODULE_USAGE_MAX_CREDIT_SECONDS,
      `got ${beat.creditedSeconds}`,
    );
    check('offline gap not credited in full', beat.dailyActiveSeconds <= MODULE_USAGE_MAX_CREDIT_SECONDS);
  }

  // ---- refresh without a successful end + lease expiry
  section('Refresh with no end delivered (heartbeat lease expiry)');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'old-tab', idempotencyKey: 'ref' });
    await rewind(s.sessionId, 20);
    await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'old-tab',
      seq: 1,
    });
    // Tab vanishes; the lease runs out.
    await rewind(s.sessionId, MODULE_USAGE_LEASE_SECONDS + 600);

    const blocked = await start({ moduleId: 'abacus', tabId: 'new-tab', idempotencyKey: 'ref-2' });
    const stale = await ModuleUsageSession.findById(s.sessionId).lean();
    check('stale session expired', stale.status === 'expired');
    check('expired with heartbeat-timeout', stale.endReason === 'heartbeat-timeout');
    check('the disconnected period is not credited', await dailySeconds('abacus') === 20);
    check('new page load reclaims the module', blocked.owned === true && blocked.sessionId !== String(s._id));
  }

  // ---- sweeper
  section('Backend sweeper');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'sweep' });
    await rewind(s.sessionId, MODULE_USAGE_LEASE_SECONDS + 3600);
    const result = await service.sweepStaleModuleUsageSessions();
    const swept = await ModuleUsageSession.findById(s.sessionId).lean();
    check('sweeper expired the session', result.expired >= 1 && swept.status === 'expired');
    check('sweeper credits nothing past the last heartbeat', await dailySeconds('abacus') === 0);
  }

  // ---- idle then resume
  section('Idle timeout and resume');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'idle-1' });
    await rewind(s.sessionId, 25);
    await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'idle',
    });
    const paused = await ModuleUsageSession.findById(s.sessionId).lean();
    check('idle ends the session', paused.status === 'ended' && paused.endReason === 'idle');

    const resumed = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'idle-2' });
    check('activity starts a fresh session', resumed.sessionId !== String(s._id));
    check(
      'resumed run adds to the same day total',
      (await ModuleDailyUsage.findOne({ userId, moduleId: 'abacus' }).lean()).sessionCount === 2,
    );
    check('idle time itself was never credited', await dailySeconds('abacus') === 25);
    check(
      'idle policy is a single shared constant',
      MODULE_USAGE_IDLE_THRESHOLD_SECONDS === 120,
      `got ${MODULE_USAGE_IDLE_THRESHOLD_SECONDS}`,
    );
  }

  // ---- logout
  section('Logout');
  await reset();
  {
    await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'lo-1' });
    await start({ moduleId: 'edu-ott', tabId: 'tab-b', idempotencyKey: 'lo-2' });
    const result = await service.endAllModuleUsageSessionsForUser(userId, 'logout');
    check('all open sessions closed', result.ended === 2, `ended=${result.ended}`);
    check(
      'nothing left active',
      (await ModuleUsageSession.countDocuments({ userId, status: 'active' })) === 0,
    );
    const rows = await ModuleUsageSession.find({ userId }).lean();
    check('logout reason recorded', rows.every((r) => r.endReason === 'logout'));
  }

  // ---- superseded login
  section('Superseded login (sign-in on another device)');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'sup' });
    await rewind(s.sessionId, 10);
    await service.endAllModuleUsageSessionsForUser(userId, 'superseded');
    const closed = await ModuleUsageSession.findById(s.sessionId).lean();
    check('old device session closed', closed.status === 'ended' && closed.endReason === 'superseded');
    check('only the bounded interval was credited', await dailySeconds('abacus') === 10);

    const rejected = await service.heartbeatModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      seq: 50,
    });
    check('superseded session stops accepting heartbeats', rejected.accepted === false);
    check('total unchanged after the rejected heartbeat', await dailySeconds('abacus') === 10);
  }

  // ---- midnight crossing
  section('Session crossing local midnight');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'mid' });
    // Put the last heartbeat 20s before the most recent local midnight; the
    // bounded end credit (45s) then spans two calendar days.
    const lastMidnight = new Date(nextLocalMidnight(new Date(), TZ).getTime() - 24 * 3600 * 1000);
    await ModuleUsageSession.findByIdAndUpdate(s.sessionId, {
      $set: { lastHeartbeatAt: new Date(lastMidnight.getTime() - 20_000) },
    });

    const ended = await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'midnight',
    });
    const rows = await ModuleDailyUsage.find({ userId, moduleId: 'abacus' }).sort({ dayKey: 1 }).lean();
    const totals = rows.reduce((sum, r) => sum + r.totalActiveSeconds, 0);

    check('credit is bounded', ended.creditedSeconds === MODULE_USAGE_MAX_CREDIT_SECONDS);
    check('two day rows written', rows.length === 2, JSON.stringify(rows.map((r) => r.dayKey)));
    check('previous day gets 20s', rows[0]?.totalActiveSeconds === 20, `got ${rows[0]?.totalActiveSeconds}`);
    check('next day gets 25s', rows[1]?.totalActiveSeconds === 25, `got ${rows[1]?.totalActiveSeconds}`);
    check('split preserves the total', totals === MODULE_USAGE_MAX_CREDIT_SECONDS);
  }

  // ---- range grouping + most used module
  section('Range grouping and most-used module');
  await reset();
  {
    const yesterday = dayKeyFor(new Date(Date.now() - 24 * 3600 * 1000), TZ);
    const seed = async (moduleId, dayKey, seconds, sessionCount) =>
      ModuleDailyUsage.create({
        userId,
        schoolId: school._id,
        userRole: 'student',
        moduleId,
        moduleName: getModuleName(moduleId),
        dayKey,
        timezone: TZ,
        totalActiveSeconds: seconds,
        sessionCount,
      });

    await seed('abacus', today, 10800, 3);
    await seed('edu-ott', today, 7800, 2);
    await seed('exams', today, 2700, 1);
    await seed('abacus', yesterday, 5700, 2);

    const todayReport = await service.getUserModuleUsageToday({ userId, timezone: TZ });
    check('today totals', todayReport.totalActiveSeconds === 21300, `got ${todayReport.totalActiveSeconds}`);
    check('modules sorted by time', todayReport.modules[0].moduleId === 'abacus');
    check('formatted duration', todayReport.modules[0].formattedDuration === '3h 00m');
    check('minutes reported', todayReport.modules[0].totalActiveMinutes === 180);
    check(
      'percentage of tracked time',
      todayReport.modules[0].percentageOfTrackedTime === 50.7,
      `got ${todayReport.modules[0].percentageOfTrackedTime}`,
    );
    check('most used module today is Abacus', todayReport.mostUsedModule.moduleName === 'Abacus');

    const weekReport = await service.getUserModuleUsageRange({
      userId,
      from: yesterday,
      to: today,
      timezone: TZ,
    });
    check('range spans both days', weekReport.totalActiveSeconds === 27000, `got ${weekReport.totalActiveSeconds}`);
    check('abacus aggregated across days', weekReport.modules[0].totalActiveSeconds === 16500);
    check('abacus session counts summed', weekReport.modules[0].sessionCount === 5);
    check('range formatted duration', weekReport.formattedDuration === '7h 30m');
  }

  // ---- aggregate reconciliation
  section('Aggregate reconciliation with detailed sessions');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'rec' });
    await rewind(s.sessionId, 30);
    await service.heartbeatModuleUsageSession({ userId, sessionId: s.sessionId, tabId: 'tab-a', seq: 1 });
    await rewind(s.sessionId, 20);
    await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'navigation',
    });

    const sessions = await ModuleUsageSession.find({ userId }).lean();
    const sessionTotal = sessions.reduce((sum, r) => sum + r.activeSeconds, 0);
    const aggregates = await ModuleDailyUsage.find({ userId }).lean();
    const aggregateTotal = aggregates.reduce((sum, r) => sum + r.totalActiveSeconds, 0);
    check(
      'daily totals reconcile with session totals',
      sessionTotal === aggregateTotal && sessionTotal === 50,
      `sessions=${sessionTotal} aggregates=${aggregateTotal}`,
    );
    check('no negative totals', aggregates.every((r) => r.totalActiveSeconds >= 0));
  }

  // ---- super admin reporting + authorization
  section('Super Admin reporting');
  await reset();
  {
    await ModuleDailyUsage.create([
      {
        userId,
        schoolId: school._id,
        userRole: 'student',
        moduleId: 'abacus',
        moduleName: 'Abacus',
        dayKey: today,
        timezone: TZ,
        totalActiveSeconds: 10800,
        sessionCount: 3,
      },
      {
        userId,
        schoolId: school._id,
        userRole: 'student',
        moduleId: 'edu-ott',
        moduleName: 'Vishwam OTT',
        dayKey: today,
        timezone: TZ,
        totalActiveSeconds: 5700,
        sessionCount: 1,
      },
    ]);

    const invoke = async (handler, req) => {
      let body = null;
      let status = 200;
      const res = {
        status(code) {
          status = code;
          return res;
        },
        json(payload) {
          body = payload;
          return res;
        },
        setHeader() {},
        send(payload) {
          body = payload;
          return res;
        },
      };
      await handler(req, res);
      return { status, body };
    };

    const summary = await invoke(superAdmin.superAdminModuleUsageSummaryHandler, {
      query: { from: today, to: today, timezone: TZ, schoolId: String(school._id) },
    });
    check('summary succeeds', summary.status === 200 && summary.body.success === true);
    check('summary totals', summary.body.data.totalActiveSeconds === 16500);
    check('summary active users', summary.body.data.activeUsers === 1);
    check('summary most-used module', summary.body.data.mostUsedModule.moduleName === 'Abacus');
    check('summary primary display', summary.body.data.modules[0].formattedDuration === '3h 00m');
    check('summary average per user', summary.body.data.avgFormattedDurationPerActiveUser === '4h 35m');
    check('summary lists module filter options', summary.body.data.availableModules.length === LMS_MODULE_IDS.length);

    const scopedOut = await invoke(superAdmin.superAdminModuleUsageSummaryHandler, {
      query: { from: today, to: today, timezone: TZ, schoolId: String(new mongoose.Types.ObjectId()) },
    });
    check('school scope narrows results', scopedOut.body.data.totalActiveSeconds === 0);

    const roleFiltered = await invoke(superAdmin.superAdminModuleUsageSummaryHandler, {
      query: { from: today, to: today, timezone: TZ, role: 'teacher' },
    });
    check('role filter narrows results', roleFiltered.body.data.totalActiveSeconds === 0);

    const badRole = await invoke(superAdmin.superAdminModuleUsageSummaryHandler, {
      query: { from: today, to: today, role: 'root' },
    });
    check('invalid role rejected', badRole.status === 400);

    const badModule = await invoke(superAdmin.superAdminModuleUsageSummaryHandler, {
      query: { from: today, to: today, moduleId: 'not-a-module' },
    });
    check('unknown module filter rejected', badModule.status === 400);

    const usersReport = await invoke(superAdmin.superAdminModuleUsageUsersHandler, {
      query: { from: today, to: today, timezone: TZ },
    });
    check('users report returns the user', usersReport.body.data.users.length === 1);
    check('user row has module split', usersReport.body.data.users[0].modules.length === 2);
    check('user most-used module', usersReport.body.data.users[0].mostUsedModule.moduleName === 'Abacus');

    const searchMiss = await invoke(superAdmin.superAdminModuleUsageUsersHandler, {
      query: { from: today, to: today, search: 'zzz-no-such-user' },
    });
    check('user search filters', searchMiss.body.data.users.length === 0);

    const detail = await invoke(superAdmin.superAdminModuleUsageUserDetailHandler, {
      params: { userId: String(userId) },
      query: { from: today, to: today, timezone: TZ },
    });
    check('user detail resolves', detail.body.data.user.userId === String(userId));
    check('user detail module split', detail.body.data.modules.length === 2);

    const badUser = await invoke(superAdmin.superAdminModuleUsageUserDetailHandler, {
      params: { userId: 'not-an-id' },
      query: {},
    });
    check('invalid user id rejected', badUser.status === 400);

    const exported = await invoke(superAdmin.superAdminModuleUsageExportHandler, {
      query: { from: today, to: today, timezone: TZ, groupBy: 'module' },
    });
    check('CSV export renders', typeof exported.body === 'string' && exported.body.includes('Abacus'));
    check('CSV export carries the period', exported.body.includes(today));
  }

  section('Super Admin authorization');
  {
    const gate = requireSuperAdminModule('analytics');
    const run = async (user) => {
      let status = 200;
      let nexted = false;
      const res = {
        status(code) {
          status = code;
          return res;
        },
        json() {
          return res;
        },
      };
      await gate({ user }, res, () => {
        nexted = true;
      });
      return { status, nexted };
    };

    check('owner allowed', (await run({ role: 'super-admin', isSuperAdminOwner: true })).nexted === true);
    check(
      'operator with analytics allowed',
      (await run({ role: 'super-admin', superAdminModules: ['analytics'] })).nexted === true,
    );
    const denied = await run({ role: 'super-admin', superAdminModules: ['products'] });
    check('operator without analytics denied', denied.nexted === false && denied.status === 403);
    const nonSuper = await run({ role: 'admin' });
    check('non super-admin denied', nonSuper.nexted === false && nonSuper.status === 403);
  }

  // ---- rebuild reconciliation
  section('Aggregate rebuild from sessions');
  await reset();
  {
    const s = await start({ moduleId: 'abacus', tabId: 'tab-a', idempotencyKey: 'rb' });
    await rewind(s.sessionId, 40);
    await service.heartbeatModuleUsageSession({ userId, sessionId: s.sessionId, tabId: 'tab-a', seq: 1 });
    await service.endModuleUsageSession({
      userId,
      sessionId: s.sessionId,
      tabId: 'tab-a',
      endReason: 'navigation',
    });

    const before = await ModuleDailyUsage.find({ userId }).lean();
    const beforeTotal = before.reduce((sum, r) => sum + r.totalActiveSeconds, 0);

    // Simulate drift, then re-derive from the detailed sessions the same way
    // scripts/rebuild-module-daily-usage.mjs does.
    await ModuleDailyUsage.updateMany({ userId }, { $set: { totalActiveSeconds: 999999 } });
    const sessions = await ModuleUsageSession.find({ userId }).lean();
    const rebuilt = new Map();
    for (const session of sessions) {
      const segments = splitIntervalByDay(
        session.startedAt,
        session.lastHeartbeatAt,
        session.timezone,
        session.activeSeconds,
      );
      for (const segment of segments) {
        rebuilt.set(segment.dayKey, (rebuilt.get(segment.dayKey) || 0) + segment.seconds);
      }
    }
    const rebuiltTotal = [...rebuilt.values()].reduce((sum, v) => sum + v, 0);
    check(
      'rebuild reproduces the live totals',
      rebuiltTotal === beforeTotal && beforeTotal === 40,
      `rebuilt=${rebuiltTotal} live=${beforeTotal}`,
    );
  }

  // ---- cleanup
  await mongoose.connection.dropDatabase();
  console.log(`\nDropped scratch database: ${dbName}`);
  await mongoose.disconnect();
}

async function main() {
  console.log('Module usage verification\n=========================');
  verifyRegistryParity();
  verifyRouteResolution();
  verifyMidnightSplitting();

  if (!OFFLINE_ONLY) {
    await runDatabaseChecks();
  } else {
    console.log('\nSkipping database checks (--offline)');
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error('\nVerification crashed:', err);
  try {
    if (mongoose.connection.readyState === 1) {
      const name = mongoose.connection.db.databaseName;
      if (name.includes('module_usage_verify')) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  } catch {
    /* ignore */
  }
  process.exit(1);
});
