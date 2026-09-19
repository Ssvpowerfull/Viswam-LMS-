import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Sessions from '../models/ModuleUsageSession.js';
import Daily from '../models/ModuleDailyUsage.js';
import AbacusStudent from '../models/AbacusStudent.js';
import AbacusSchool from '../models/AbacusSchool.js';
import { startModuleUsageSession, heartbeatModuleUsageSession, endModuleUsageSession } from '../services/moduleUsageService.js';
import { normalizeUsagePlatform, usagePlatformSeconds } from '../utils/moduleUsagePlatform.js';
import { superAdminModuleUsageSummaryHandler } from '../controllers/superAdminModuleUsageController.js';

// In-memory model adapters: exercise the real service without a database.
const uid = new mongoose.Types.ObjectId();
let session;
let total;
let platforms;
const query = (value) => ({ select() { return this; }, limit() { return this; }, lean: async () => value });
User.findById = () => query({ _id: uid, role: 'student' });
AbacusStudent.findById = () => query({ _id: uid, schoolId: uid, isActive: true });
AbacusSchool.findById = () => query({ _id: uid, isActive: true });
Sessions.find = () => query([]);
Sessions.findOne = (filter) => query(filter._id ? { ...session } : null);
Sessions.findById = () => query({ ...session });
Sessions.create = async (doc) => {
  session = { _id: new mongoose.Types.ObjectId(), ...doc };
  return { toObject: () => ({ ...session }) };
};
Sessions.findOneAndUpdate = async (filter, update) => {
  if (session.status !== filter.status || (filter.lastSeq && session.lastSeq >= filter.lastSeq.$lt)) return null;
  Object.assign(session, update.$set);
  session.activeSeconds += update.$inc.activeSeconds;
  return { ...session, toObject: () => ({ ...session }) };
};
Daily.findOne = () => query({ totalActiveSeconds: total });
Daily.findOneAndUpdate = async (_filter, update) => {
  total += update.$inc?.totalActiveSeconds || 0;
  for (const [key, value] of Object.entries(update.$inc || {})) {
    if (key.startsWith('platformSeconds.')) platforms[key.split('.')[1]] += value;
  }
};

for (const platform of ['mobile', 'desktop', 'web', 'invalid']) {
  for (const moduleId of ['abacus', 'abacus-digital', 'abacus-physical']) {
    total = 0;
    platforms = { mobile: 0, desktop: 0, web: 0, unknown: 0 };
    const start = await startModuleUsageSession({ userId: uid, moduleId, clientId: 'test', clientPlatform: platform, tabId: 'tab', idempotencyKey: 'start' });
    assert.equal(session.clientPlatform, normalizeUsagePlatform(platform));
    session.lastHeartbeatAt = new Date(Date.now() - 30_000);
    const beat = await heartbeatModuleUsageSession({ userId: uid, sessionId: start.sessionId, tabId: 'tab', seq: 1 });
    assert.equal(beat.creditedSeconds, 30);
    assert.equal(platforms[normalizeUsagePlatform(platform)], 30);
    await heartbeatModuleUsageSession({ userId: uid, sessionId: start.sessionId, tabId: 'tab', seq: 1 });
    assert.equal(total, 30, 'duplicate heartbeat must not credit again');
    session.lastHeartbeatAt = new Date(Date.now() - 10_000);
    await endModuleUsageSession({ userId: uid, sessionId: start.sessionId, tabId: 'tab' });
    assert.equal(total, 40);
    assert.equal(platforms[normalizeUsagePlatform(platform)], 40);
  }
}
assert.deepEqual(usagePlatformSeconds({ totalActiveSeconds: 100 }), { mobile: 0, desktop: 0, web: 0, unknown: 100 });
Daily.aggregate = async (pipeline) => {
  const group = pipeline.find((stage) => stage.$group)?.$group;
  if (group?._id === '$moduleId') {
    assert.deepEqual(group.mobileSeconds, { $sum: '$platformSeconds.mobile' });
    return [{ _id: 'abacus-digital', totalActiveSeconds: 100, mobileSeconds: 30, desktopSeconds: 40, webSeconds: 10, sessionCount: 4, activeUsers: [uid] }];
  }
  return [{ activeUsers: 1 }];
};
let report;
await superAdminModuleUsageSummaryHandler({ query: { moduleId: 'abacus', from: '2026-09-18', to: '2026-09-18' } }, { json: (body) => { report = body; } });
assert.deepEqual(report.data.modules[0].platformSeconds, { mobile: 30, desktop: 40, web: 10, unknown: 20 });
console.log('Abacus platform start/heartbeat/end, duplicate protection and report totals passed (no database).');
