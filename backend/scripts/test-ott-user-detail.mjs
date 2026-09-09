// Run: node backend/scripts/test-ott-user-detail.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { buildOttUserVideoDetail, getSchoolOttUserDetail, loadAccessibleOttVideos } from '../services/ottUserDetailService.js';
import { upsertWatchProgress } from '../services/ottService.js';
import School from '../models/School.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Progress from '../models/OttWatchProgress.js';
import Daily from '../models/OttDailyActivity.js';
import Download from '../models/OttDownload.js';
import Stream from '../models/OttVideoView.js';
import Content from '../models/Content.js';

const query = (value) => ({
  select: () => query(value), populate: () => query(value), sort: () => query(value),
  lean: async () => structuredClone(value),
});
const empty = { accessible: [], downloads: [], streams: [], progress: [] };

test('downloaded-only videos are listed at zero watch progress and are not counted as watched', () => {
  const result = buildOttUserVideoDetail({ ...empty,
    accessible: [{ _id: 'a', title: 'Lesson A' }, { _id: 'b', title: 'Lesson B' }],
    downloads: [{ contentId: 'a', bytes: 1024, createdAt: new Date() }],
  });
  assert.equal(result.summary.downloadedVideos, 1);
  assert.equal(result.summary.accessibleVideos, 2);
  assert.equal(result.summary.watchedVideos, 0);
  assert.equal(result.summary.notStartedVideos, 2);
  assert.equal(result.videos[0].progressPercent, 0);
  assert.equal(result.videos[0].downloadProgressPercent, null);
});

test('counts distinct accessible videos once across streaming and downloads', () => {
  const result = buildOttUserVideoDetail({
    accessible: [{ _id: 'a', title: 'A' }, { _id: 'a', title: 'A' }, { _id: 'b', title: 'B' }, { _id: 'c', title: 'C' }],
    downloads: [{ contentId: 'a' }, { contentId: 'a' }, { contentId: 'b' }],
    streams: [{ contentId: 'a', totalViews: 3 }, { contentId: 'b', totalViews: 0 }],
    progress: [
      { contentId: 'a', progressPercent: 100, completed: true, watchTimeSeconds: 1500 },
      { contentId: 'b', progressPercent: 30, watchTimeSeconds: 200 },
    ],
  });
  assert.equal(result.summary.downloadedVideos, 2);
  assert.equal(result.summary.streamedVideos, 1);
  assert.equal(result.summary.accessibleVideos, 3);
  assert.equal(result.summary.watchedVideos, 2);
  assert.equal(result.summary.completedVideos, 1);
  assert.equal(result.summary.progressPercent, 67);
  assert.equal(result.summary.completionPercent, 33);
  assert.equal(result.videos.length, 3);
});

test('historical activity stays visible but cannot inflate current access progress', () => {
  const result = buildOttUserVideoDetail({ ...empty,
    accessible: [{ _id: 'new', title: 'New video' }],
    progress: [{ contentId: 'old', title: 'Old video', completed: true, progressPercent: 100 }],
    downloads: [{ contentId: 'old' }],
  });
  assert.equal(result.summary.downloadedVideos, 1);
  assert.equal(result.summary.watchedVideos, 0);
  assert.equal(result.summary.completedVideos, 0);
  assert.equal(result.videos.find((video) => video.contentId === 'old').hasAccess, false);
  assert.equal(result.videos.find((video) => video.contentId === 'old').title, 'Old video');
});

test('preserves separate mode percentages and infers streaming percent from combined-only records', () => {
  const result = buildOttUserVideoDetail({ ...empty,
    progress: [
      { contentId: 'legacy', progressPercent: 60 },
      { contentId: 'both', progressPercent: 20,
        stream: { progressPercent: 40, lastWatchedAt: new Date() },
        download: { progressPercent: 80, lastWatchedAt: new Date() } },
    ],
  });
  const legacy = result.videos.find((video) => video.contentId === 'legacy');
  assert.equal(legacy.progressPercent, 60);
  assert.equal(legacy.streamProgressPercent, 60);
  assert.equal(legacy.downloadProgressPercent, null);
  const both = result.videos.find((video) => video.contentId === 'both');
  assert.equal(both.streamProgressPercent, 40);
  assert.equal(both.downloadProgressPercent, 80);
  assert.equal(both.progressPercent, 80);
});

test('stream views with combined-only progress fill Streaming watched', () => {
  const result = buildOttUserVideoDetail({ ...empty,
    accessible: [{ _id: 's', title: 'Streamed lesson' }],
    streams: [{ contentId: 's', totalViews: 2, lastViewedAt: new Date() }],
    progress: [{ contentId: 's', progressPercent: 24, watchTimeSeconds: 180 }],
  });
  const video = result.videos[0];
  assert.equal(video.streamViews, 2);
  assert.equal(video.streamProgressPercent, 24);
  assert.equal(video.downloadProgressPercent, null);
  assert.equal(result.summary.streamedVideos, 1);
});

test('download-only combined progress fills Downloaded watched, not Streaming watched', () => {
  const result = buildOttUserVideoDetail({ ...empty,
    accessible: [{ _id: 'd', title: 'Downloaded lesson' }],
    downloads: [{ contentId: 'd', createdAt: new Date() }],
    progress: [{ contentId: 'd', progressPercent: 24, watchTimeSeconds: 180 }],
  });
  const video = result.videos[0];
  assert.equal(video.streamProgressPercent, null);
  assert.equal(video.downloadProgressPercent, 24);
});

test('zero-access accounts have a finite zero percentage', () => {
  const result = buildOttUserVideoDetail(empty);
  assert.equal(result.summary.progressPercent, 0);
  assert.equal(result.summary.completionPercent, 0);
  assert.equal(result.summary.notStartedVideos, 0);
});

test('counts an entire licensed catalog rather than truncating at a page size', () => {
  const accessible = Array.from({ length: 701 }, (_, index) => ({ _id: String(index), title: `Video ${index}` }));
  const result = buildOttUserVideoDetail({ ...empty, accessible });
  assert.equal(result.summary.accessibleVideos, 701);
  assert.equal(result.videos.length, 701);
});

test('suspended schools have no currently accessible catalog', async () => {
  const accessible = await loadAccessibleOttVideos({ _id: 'user' }, 'teacher', { ottRestrictions: { status: 'suspended' } });
  assert.deepEqual(accessible, []);
});

test('rejects invalid identifiers before reading any user data', async () => {
  await assert.rejects(getSchoolOttUserDetail('bad', 'bad'), { status: 400 });
});

test('rejects a login outside the requested school before loading its activity', async (t) => {
  const schoolId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  t.mock.method(School, 'findById', () => query({ _id: schoolId.toString(), adminUserId: adminId.toString() }));
  t.mock.method(User, 'findOne', (filter) => {
    assert.equal(String(filter.schoolId), String(schoolId));
    return query(filter.role === 'admin' ? { _id: adminId.toString() } : null);
  });
  t.mock.method(Teacher, 'findOne', (filter) => {
    assert.equal(String(filter.adminId), String(adminId));
    assert.equal(String(filter._id), String(userId));
    return query(null);
  });
  const activity = t.mock.method(Progress, 'find', () => { throw new Error('Must not read activity'); });
  await assert.rejects(getSchoolOttUserDetail(String(schoolId), String(userId)), { status: 404 });
  assert.equal(activity.mock.callCount(), 0);
});

test('loads one school login with its own activity and no playback URLs or credentials', async (t) => {
  const schoolId = new mongoose.Types.ObjectId().toString();
  const adminId = new mongoose.Types.ObjectId().toString();
  const userId = new mongoose.Types.ObjectId().toString();
  const contentId = new mongoose.Types.ObjectId().toString();
  t.mock.method(School, 'findById', () => query({ _id: schoolId, adminUserId: adminId, ottRestrictions: { status: 'suspended' } }));
  t.mock.method(User, 'findOne', (filter) => query(filter.role === 'admin' ? { _id: adminId } : null));
  t.mock.method(Teacher, 'findOne', () => query({ _id: userId, adminId, username: 'teacher-one', fullName: 'Teacher', password: 'never-return-this' }));
  t.mock.method(Download, 'find', (filter) => {
    assert.deepEqual(filter, { userId, schoolId });
    return query([{ contentId, title: 'Lesson', bytes: 1024, fileUrl: 'private-url' }]);
  });
  t.mock.method(Stream, 'find', (filter) => {
    assert.deepEqual(filter, { userId, schoolId });
    return query([{ contentId, totalViews: 2 }]);
  });
  t.mock.method(Progress, 'find', (filter) => {
    assert.deepEqual(filter, { userId });
    return query([{ contentId, progressPercent: 50 }]);
  });
  t.mock.method(Content, 'find', () => query([{ _id: contentId, title: 'Lesson' }]));
  const result = await getSchoolOttUserDetail(schoolId, userId);
  assert.equal(result.user.username, 'teacher-one');
  assert.equal(result.videos[0].progressPercent, 50);
  assert.equal(result.summary.downloadedVideos, 1);
  assert.equal(result.summary.accessibleVideos, 0);
  assert.ok(!JSON.stringify(result).includes('private-url'));
  assert.ok(!JSON.stringify(result).includes('never-return-this'));
});

test('progress writes keep stream/download percentages separate and do not double daily watch time', async (t) => {
  const userId = new mongoose.Types.ObjectId().toString();
  const schoolId = new mongoose.Types.ObjectId().toString();
  const contentId = new mongoose.Types.ObjectId().toString();
  const row = { _id: contentId, userId, schoolId, contentId, watchTimeSeconds: 0 };
  let dailySeconds = 0;
  t.mock.method(User, 'findById', () => query({ schoolId }));
  t.mock.method(Progress, 'findOne', () => query(row));
  const apply = (path, value, mode) => {
    const parts = path.split('.');
    const key = parts.pop();
    const target = parts.reduce((object, part) => object[part] ||= {}, row);
    target[key] = mode === '$inc' ? (target[key] || 0) + value : mode === '$max' ? Math.max(target[key] || 0, value) : value;
  };
  t.mock.method(Progress, 'findOneAndUpdate', (_filter, update) => {
    for (const mode of ['$set', '$inc', '$max']) for (const [path, value] of Object.entries(update[mode] || {})) apply(path, value, mode);
    return query(row);
  });
  t.mock.method(Daily, 'findOneAndUpdate', async (_filter, update) => { dailySeconds += update.$inc.watchSeconds; });
  for (const [playbackMode, positionSeconds] of [['stream', 40], ['download', 80], ['stream', 20]]) {
    await upsertWatchProgress(userId, { contentId, durationSeconds: 100, positionSeconds, watchTimeDelta: 15, playbackMode });
  }
  assert.equal(row.stream.progressPercent, 40, 'replay does not lower the mode percentage');
  assert.equal(row.download.progressPercent, 80);
  assert.equal(row.stream.watchTimeSeconds, 30);
  assert.equal(row.download.watchTimeSeconds, 15);
  assert.equal(row.watchTimeSeconds, 45);
  assert.equal(dailySeconds, 45);
});
