/**
 * Rebuild ModuleDailyUsage from the detailed ModuleUsageSession rows.
 *
 * Daily aggregates are maintained incrementally by the tracking protocol; this
 * script re-derives them from source so the two collections can always be
 * reconciled (after a crash mid-credit, a manual data fix, or a bad deploy).
 *
 * Usage:
 *   node scripts/rebuild-module-daily-usage.mjs --from=2026-08-01 --to=2026-08-31
 *   node scripts/rebuild-module-daily-usage.mjs --all
 *   node scripts/rebuild-module-daily-usage.mjs --all --dry-run
 *
 * A session that crossed local midnight is re-split across the correct dayKeys
 * using the same helper the live tracker uses, so rebuilt totals match.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { normalizeUsagePlatform } from '../utils/moduleUsagePlatform.js';
import ModuleUsageSession from '../models/ModuleUsageSession.js';
import ModuleDailyUsage from '../models/ModuleDailyUsage.js';
import { getModuleName } from '../constants/moduleRegistry.js';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';
import { isDayKey, splitIntervalByDay } from '../utils/moduleUsageTime.js';

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : null;
}

const DRY_RUN = process.argv.includes('--dry-run');
const ALL = process.argv.includes('--all');
const FROM = arg('from');
const TO = arg('to');

async function main() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI is not set');

  if (!ALL && !(isDayKey(FROM) && isDayKey(TO))) {
    throw new Error('Pass --all, or --from=YYYY-MM-DD --to=YYYY-MM-DD');
  }

  await mongoose.connect(uri);
  console.log(`Connected to ${mongoose.connection.db.databaseName}`);

  const filter = ALL ? {} : { dayKey: { $gte: FROM, $lte: TO } };
  const sessions = await ModuleUsageSession.find(filter).lean();
  console.log(`Scanning ${sessions.length} session(s)…`);

  /** key: `${userId}|${moduleId}|${dayKey}` */
  const buckets = new Map();

  for (const s of sessions) {
    const tz = s.timezone || DEFAULT_MODULE_USAGE_TIMEZONE;
    const seconds = Math.max(0, Math.round(Number(s.activeSeconds) || 0));
    // Credited window = start .. last accepted heartbeat (never endedAt, which
    // can include time the tab was disconnected).
    const from = new Date(s.startedAt);
    const to = new Date(s.lastHeartbeatAt || s.startedAt);
    const segments = seconds > 0 ? splitIntervalByDay(from, to, tz, seconds) : [];
    const targets = segments.length
      ? segments
      : [{ dayKey: s.dayKey, seconds: 0, from, to }];

    targets.forEach((segment, index) => {
      const key = `${s.userId}|${s.moduleId}|${segment.dayKey}`;
      const bucket = buckets.get(key) || {
        userId: s.userId,
        schoolId: s.schoolId || null,
        adminId: s.adminId || null,
        userRole: s.userRole || '',
        moduleId: s.moduleId,
        moduleName: s.moduleName || getModuleName(s.moduleId),
        dayKey: segment.dayKey,
        timezone: tz,
        totalActiveSeconds: 0,
        platformSeconds: { mobile: 0, desktop: 0, web: 0, unknown: 0 },
        sessionCount: 0,
        firstStartedAt: null,
        lastEndedAt: null,
      };
      bucket.totalActiveSeconds += segment.seconds;
      bucket.platformSeconds[normalizeUsagePlatform(s.clientPlatform)] += segment.seconds;
      // Each session is counted once, on the day it started.
      if (index === 0) bucket.sessionCount += 1;
      if (!bucket.firstStartedAt || segment.from < bucket.firstStartedAt) {
        bucket.firstStartedAt = segment.from;
      }
      const ended = s.endedAt || segment.to;
      if (!bucket.lastEndedAt || ended > bucket.lastEndedAt) bucket.lastEndedAt = ended;
      buckets.set(key, bucket);
    });
  }

  console.log(`Derived ${buckets.size} daily aggregate row(s).`);

  if (DRY_RUN) {
    const sample = [...buckets.values()].slice(0, 10);
    for (const b of sample) {
      console.log(`  ${b.dayKey}  ${b.moduleId.padEnd(16)} user=${b.userId}  ${b.totalActiveSeconds}s  x${b.sessionCount}`);
    }
    console.log('Dry run — nothing written.');
  } else {
    const deleted = await ModuleDailyUsage.deleteMany(ALL ? {} : { dayKey: { $gte: FROM, $lte: TO } });
    console.log(`Removed ${deleted.deletedCount} stale aggregate row(s).`);
    const rows = [...buckets.values()];
    for (let i = 0; i < rows.length; i += 500) {
      await ModuleDailyUsage.insertMany(rows.slice(i, i + 500), { ordered: false });
    }
    console.log(`Rebuilt ${rows.length} aggregate row(s).`);
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Rebuild failed:', err?.message || err);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
