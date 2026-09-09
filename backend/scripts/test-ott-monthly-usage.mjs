// Runs against a temporary local MongoDB, never an application database.
// Windows: $env:TEST_MONGOD_PATH='C:/Program Files/MongoDB/Server/8.3/bin/mongod.exe'; node backend/scripts/test-ott-monthly-usage.mjs
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { createServer } from 'node:net';
import mongoose from 'mongoose';
import View from '../models/OttVideoView.js';
import Download from '../models/OttDownload.js';
import School from '../models/School.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Subject from '../models/Subject.js';
import Class from '../models/Class.js';
import Progress from '../models/OttWatchProgress.js';
import Daily from '../models/OttDailyActivity.js';
import { loadMonthlyStreamRows, summarizeMonthlyStreams, streamStartedUpdate, requireReportMonth } from '../services/ottMonthlyStreamService.js';
import { getViewRecord } from '../services/ottStreamService.js';
import { getSchoolOttUsageDetail, getSchoolsOttUsageAnalytics, upsertWatchProgress } from '../services/ottService.js';
import { getSchoolOttUserDetail } from '../services/ottUserDetailService.js';
import { getSchoolUsersOttWatchLog } from '../services/ottUsageService.js';

let mongo, directory;
const id = () => new mongoose.Types.ObjectId();
const schoolId = id(), otherSchoolId = id(), userId = id();
const videos = [id(), id(), id(), id()];
const at = (month, day = '15') => new Date(`2026-${month}-${day}T12:00:00Z`);
before(async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  directory = await mkdtemp(join(tmpdir(), 'viswam-monthly-test-'));
  mongo = spawn(process.env.TEST_MONGOD_PATH || 'mongod', ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(port), '--quiet', '--logpath', join(directory, 'mongo.log')], { windowsHide: true, stdio: 'ignore' });
  let launchError;
  mongo.on('error', (error) => { launchError = error; });
  for (let attempt = 0; attempt < 30; attempt++) {
    if (launchError) throw launchError;
    try { await mongoose.connect(`mongodb://127.0.0.1:${port}/isolated_ott_test`, { serverSelectionTimeoutMS: 400 }); break; }
    catch (error) { if (attempt === 29) throw error; }
  }
  await Promise.all([View.init(), Download.init(), Progress.init()]);
  await School.collection.insertMany([{ _id: schoolId, name: 'Report school' }, { _id: otherSchoolId, name: 'Other school' }]);
  await User.collection.insertOne({ _id: userId, schoolId, role: 'student', fullName: 'Test student' });
  await Content.collection.insertMany(videos.map((_id, i) => ({ _id, title: `Lesson ${i + 1}`, channel: 'ott' })));
  await Download.collection.insertMany([
    { userId, schoolId, contentId: videos[0], monthKey: '2026-06', bytes: 100, createdAt: at('06') },
    { userId: id(), schoolId, contentId: videos[0], monthKey: '2026-06', bytes: 100, createdAt: at('06', '20') },
    { userId, schoolId, contentId: videos[1], monthKey: '2026-07', bytes: 200, createdAt: at('07') },
    { userId, schoolId, contentId: videos[2], monthKey: '2026-08', bytes: 300, createdAt: at('08') },
    { userId: id(), schoolId: otherSchoolId, contentId: videos[3], monthKey: '2026-06', bytes: 900, createdAt: at('06') },
  ]);
  await View.collection.insertMany([
    { userId, schoolId, contentId: videos[0], totalViews: 100, createdAt: at('06'), lastViewedAt: at('09'), analyticsLegacy: { totalViews: 0 }, monthlyViews: {
      '2026-06': { views: 2, lastViewedAt: at('06') }, '2026-07': { views: 3, lastViewedAt: at('07') }, '2026-08': { views: 4, lastViewedAt: at('08') }, '2026-09': { views: 91, lastViewedAt: at('09') },
    } },
    { userId, schoolId, contentId: videos[1], totalViews: 5, createdAt: at('07', '01'), lastViewedAt: at('07') },
    { userId, schoolId, contentId: videos[2], totalViews: 12, createdAt: at('06'), lastViewedAt: at('08') },
    { userId, schoolId, contentId: videos[3], totalViews: 0, createdAt: at('06'), lastViewedAt: null },
    { userId: id(), schoolId: otherSchoolId, contentId: videos[3], totalViews: 20, createdAt: at('06'), lastViewedAt: at('06') },
  ]);
  await Progress.collection.insertOne({ userId, schoolId, contentId: videos[0], progressPercent: 99, lastWatchedAt: at('09'), monthlyProgress: {
    '2026-06': { progressPercent: 25, lastWatchedAt: at('06'), watchTimeSeconds: 1500 },
  } });
});
after(async () => {
  await mongoose.disconnect();
  if (mongo?.exitCode === null) {
    const stopped = new Promise((resolve) => mongo.once('exit', resolve));
    mongo.kill(); await stopped;
  }
  if (directory) {
    assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith('viswam-monthly-test-'));
    await rm(directory, { recursive: true, force: true });
  }
});

test('June, July and August cards, lists, counts and last dates contain only that month', async () => {
  for (const [month, downloads, streams, unique, content] of [['06', 2, 2, 1, 0], ['07', 1, 8, 2, 1], ['08', 1, 4, 1, 2]]) {
    const monthKey = `2026-${month}`;
    const detail = await getSchoolOttUsageDetail(String(schoolId), { monthKey });
    assert.equal(detail.monthKey, monthKey);
    assert.equal(detail.summary.monthDownloads, downloads);
    assert.equal(detail.quota.monthKey, monthKey);
    assert.equal(detail.quota.schoolBytesUsed, month === '08' ? 300 : 200);
    assert.equal(detail.summary.uniqueDownloadedVideos, 1);
    assert.equal(detail.summary.uniqueStreamedVideos, unique);
    assert.equal(detail.summary.totalStreams, streams);
    assert.equal(detail.downloadedVideos[0].contentId, String(videos[content]));
    assert.equal(detail.downloadedVideos[0].downloadCount, downloads);
    assert.equal(new Date(detail.summary.lastVideoDownloaded.at).toISOString().slice(0, 7), monthKey);
    assert.ok(detail.streamedVideos.every((v) => new Date(v.lastStreamedAt).toISOString().startsWith(monthKey)));
    assert.equal(detail.summary.streamHistoryIncomplete, true);
    const analytics = await getSchoolsOttUsageAnalytics({ monthKey });
    const row = analytics.schools.find((r) => r.schoolId === String(schoolId));
    assert.equal(row.monthDownloads, downloads);
    assert.equal(row.videosDownloaded, 1);
    assert.equal(row.videosStreamed, unique);
    assert.equal(row.totalStreams, streams);
    assert.equal(row.streamHistoryIncomplete, true);
  }
});

test('monthly watch percentage survives later playback and never uses latest lifetime progress', async () => {
  const june = await getSchoolOttUsageDetail(String(schoolId), { monthKey: '2026-06' });
  assert.equal(june.downloadedVideos[0].avgPercentWatched, 25);
  const log = await getSchoolUsersOttWatchLog(String(schoolId), { monthKey: '2026-06' });
  assert.equal(log.rows.find((row) => row.contentId === String(videos[0])).progressPercent, 25);
  assert.equal(log.rows.find((row) => row.contentId === String(videos[0])).watchMinutes, 25);
  const august = await getSchoolOttUsageDetail(String(schoolId), { monthKey: '2026-08' });
  assert.equal(august.streamedVideos[0].avgPercentWatched, undefined);
});

test('empty months do not inherit lifetime counts or prepared zero-view videos', async () => {
  const detail = await getSchoolOttUsageDetail(String(schoolId), { monthKey: '2026-05' });
  assert.equal(detail.summary.totalStreams, 0);
  assert.equal(detail.summary.uniqueDownloadedVideos, 0);
  assert.deepEqual(detail.streamedVideos, []);
  assert.equal(detail.summary.streamHistoryIncomplete, false);
});

test('stream starts retain old counters and partition at UTC month boundaries, even after policy reset', async () => {
  const contentId = id(), viewer = id();
  await View.create({ userId: viewer, schoolId, contentId, totalViews: 6, maxViews: null, createdAt: at('06'), lastViewedAt: at('06') });
  await View.updateOne({ userId: viewer, contentId }, streamStartedUpdate(schoolId, new Date('2026-07-31T23:59:59.999Z')));
  await View.updateOne({ userId: viewer, contentId }, streamStartedUpdate(schoolId, new Date('2026-08-01T00:00:00.000Z')));
  await getViewRecord(viewer, schoolId, contentId, 10);
  const saved = await View.findOne({ userId: viewer, contentId }).lean();
  assert.equal(saved.totalViews, 0);
  assert.equal(saved.analyticsLegacy.totalViews, 6);
  for (const [month, count] of [['06', 6], ['07', 1], ['08', 1]]) {
    const report = summarizeMonthlyStreams(await loadMonthlyStreamRows({ userId: viewer }, `2026-${month}`));
    assert.equal(report.totalStreams, count);
    assert.equal(report.streamHistoryIncomplete, false);
  }
});

test('concurrent stream starts do not duplicate the legacy baseline or lose monthly increments', async () => {
  const contentId = id(), viewer = id();
  await View.create({ userId: viewer, schoolId, contentId, totalViews: 7, createdAt: at('06'), lastViewedAt: at('06') });
  await Promise.all(Array.from({ length: 8 }, () => View.updateOne({ userId: viewer, contentId }, streamStartedUpdate(schoolId, at('09')))));
  const saved = await View.findOne({ userId: viewer, contentId }).lean();
  assert.equal(saved.analyticsLegacy.totalViews, 7);
  assert.equal(saved.monthlyViews['2026-09'].views, 8);
  assert.equal(saved.totalViews, 15);
});

test('schema accepts separate modes and month snapshots while counting watch time once', async () => {
  const contentId = id();
  await upsertWatchProgress(String(userId), { contentId: String(contentId), positionSeconds: 1500, durationSeconds: 3000, watchTimeDelta: 1500, playbackMode: 'download' });
  const saved = await Progress.findOne({ userId, contentId }).lean();
  assert.equal(saved.watchTimeSeconds, 1500);
  assert.equal(saved.download.progressPercent, 50);
  assert.equal(saved.monthlyProgress[new Date().toISOString().slice(0, 7)].watchTimeSeconds, 1500);
});

test('streamed watch time and percentage appear on the Watch Log', async () => {
  const contentId = id();
  await upsertWatchProgress(String(userId), {
    contentId: String(contentId),
    positionSeconds: 900,
    durationSeconds: 1800,
    watchTimeDelta: 900,
    playbackMode: 'stream',
    title: 'Streamed lesson',
  });
  const log = await getSchoolUsersOttWatchLog(String(schoolId));
  const row = log.rows.find((item) => item.contentId === String(contentId));
  assert.equal(row.watchMinutes, 15);
  assert.equal(row.progressPercent, 50);
  assert.equal(row.completed, false);
  assert.equal(row.videoTitle, 'Streamed lesson');
});

test('watch time includes streamed monthly minutes even when the daily ledger only has downloads', async () => {
  const contentId = id();
  await Daily.collection.insertOne({ userId, schoolId, dayKey: '2026-04-10', watchSeconds: 600 });
  await Progress.collection.insertOne({
    userId, schoolId, contentId,
    monthlyProgress: { '2026-04': { watchTimeSeconds: 1500, lastWatchedAt: at('04') } },
  });
  const detail = await getSchoolOttUsageDetail(String(schoolId), { monthKey: '2026-04' });
  assert.equal(detail.summary.watchMinutes, 25);
  const analytics = await getSchoolsOttUsageAnalytics({ monthKey: '2026-04' });
  const row = analytics.schools.find((item) => item.schoolId === String(schoolId));
  assert.equal(row.watchMinutes, 25);
});

test('invalid months cannot create unsafe field paths or silently select another month', () => {
  for (const value of ['2026-00', '2026-13', '2026-6', '2026.06', '$month']) assert.throws(() => requireReportMonth(value), { status: 400 });
});

test('offline progress stays on the viewing day and duplicate/out-of-order retries do not add watch time', async () => {
  const contentId = id();
  const payload = { contentId: String(contentId), positionSeconds: 1200, durationSeconds: 3000, playbackMode: 'download', watchSessionId: 'offline-session-test', sessionWatchSeconds: 1200, watchedAt: '2026-06-22T10:00:00Z' };
  await upsertWatchProgress(String(userId), payload);
  await upsertWatchProgress(String(userId), { ...payload, positionSeconds: 1500, sessionWatchSeconds: 1500, watchedAt: '2026-06-22T10:05:00Z' });
  await Promise.all(Array.from({ length: 4 }, () => upsertWatchProgress(String(userId), payload)));
  const saved = await Progress.findOne({ userId, contentId }).lean();
  assert.equal(saved.watchTimeSeconds, 1500);
  assert.equal(saved.download.watchTimeSeconds, 1500);
  assert.equal(saved.progressPercent, 50);
  assert.equal(saved.positionSeconds, 1500);
  assert.equal(saved.monthlyProgress['2026-06'].watchTimeSeconds, 1500);
  const day = await Daily.findOne({ userId, dayKey: '2026-06-22' }).lean();
  assert.equal(day.watchSeconds, 1500);
  // Model a previously failed ledger write, then a retry of the acknowledged progress.
  await Daily.deleteOne({ userId, dayKey: '2026-06-22' });
  await upsertWatchProgress(String(userId), { ...payload, positionSeconds: 1500, sessionWatchSeconds: 1500 });
  assert.equal((await Daily.findOne({ userId, dayKey: '2026-06-22' }).lean()).watchSeconds, 1500);
  assert.equal((await Progress.findOne({ userId, contentId }).lean()).watchTimeSeconds, 1500);
});

test('real login catalog counts all 701 licensed videos, excluding hidden, future, inactive and wrong-class content', async () => {
  const sid = id(), adminId = id(), teacherId = id(), studentId = id(), subjectId = id(), classId = id();
  const hiddenId = id();
  const school = { _id: sid, name: 'Catalog school', adminUserId: adminId, productCodes: ['VISWAM_SCHOOL'], ottRestrictions: { mode: 'hybrid', contentAccess: { mode: 'all', hiddenVideos: [hiddenId] } } };
  const assignments = [{ productCode: 'VISWAM_SCHOOL', classLicenses: [{ classNumber: '6', subjects: ['Maths'] }] }];
  await School.collection.insertOne(school);
  await User.collection.insertMany([
    { _id: adminId, username: 'catalog_admin', isAsliPrepExclusive: true, email: 'catalog_admin@example.test', role: 'admin', schoolId: sid, board: 'CBSE', productCodes: ['VISWAM_SCHOOL'], productAssignments: assignments },
    { _id: studentId, username: 'catalog_student', email: 'catalog_student@example.test', role: 'student', schoolId: sid, assignedAdmin: adminId, assignedClass: classId, assignedSubjects: [subjectId], licensedProductCode: 'VISWAM_SCHOOL', board: 'CBSE' },
  ]);
  await Teacher.collection.insertOne({ _id: teacherId, adminId, username: 'catalog_teacher', productAssignments: assignments });
  await Subject.collection.insertOne({ _id: subjectId, name: 'Maths', classNumber: '6', productCode: 'VISWAM_SCHOOL', board: 'CBSE', isActive: true });
  await Class.collection.insertOne({ _id: classId, classNumber: '6', assignedSubjects: [subjectId], productCode: 'VISWAM_SCHOOL', assignedAdmin: adminId, isActive: true });
  const lesson = { title: 'Maths lesson', contentChannel: 'ott', type: 'Video', isActive: true, subject: subjectId, classNumber: '6', productCode: 'VISWAM_SCHOOL' };
  await Content.collection.insertMany([
    ...Array.from({ length: 701 }, () => ({ ...lesson, _id: id() })),
    { ...lesson, _id: hiddenId }, { ...lesson, _id: id(), classNumber: '7' },
    { ...lesson, _id: id(), isActive: false }, { ...lesson, _id: id(), type: 'TextBook' },
    { ...lesson, _id: id(), publishSchedule: { mode: 'once', publishAt: new Date('2099-01-01T00:00:00Z') } },
  ]);
  for (const login of [teacherId, studentId]) {
    const detail = await getSchoolOttUserDetail(String(sid), String(login));
    assert.equal(detail.summary.accessibleVideos, 701, detail.user.role);
    assert.equal(detail.summary.watchedVideos, 0);
    assert.equal(detail.summary.notStartedVideos, 701);
    assert.ok(detail.videos.every((video) => video.hasAccess));
  }
});
