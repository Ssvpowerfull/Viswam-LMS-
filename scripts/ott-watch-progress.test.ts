// Node 22+: node --experimental-transform-types --test scripts/ott-watch-progress.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { WatchProgressAccumulator as WebAccumulator } from '../client/src/lib/ott/watch-progress-accumulator.ts';
import { WatchProgressAccumulator as MobileAccumulator } from '../mobile/src/lib/ott/watch-progress-accumulator.ts';
import { parsePlayerTiming } from '../client/src/lib/ott/player-timing.ts';
import { BUNNY_PROGRESS_SCRIPT, WEB_VIDEO_PROGRESS_SCRIPT, parsePlaybackMessage } from '../mobile/src/lib/ott/playback-bridge.ts';

for (const [platform, Accumulator] of [['web', WebAccumulator], ['mobile', MobileAccumulator]] as const) {
  for (const interval of [0.25, 0.5, 1, 2, 3, 15]) {
    test(`${platform}: a 25-minute video records 1500 seconds with ${interval}s callbacks`, () => {
      let now = 0;
      const accumulator = new Accumulator(() => now);
      let total = 0;
      for (let position = interval; position <= 1500; position += interval) {
        now = position * 1000;
        total += accumulator.recordTimeUpdate(position, 1500).delta;
      }
      total += accumulator.forceFlush(1500, 1500).delta;
      assert.equal(total, 1500);
      assert.equal(accumulator.forceFlush().shouldFlush, false, 'cleanup must not double count');
    });
  }

  test(`${platform}: pause includes the final fraction and rejects forward/backward seeks`, () => {
    let now = 0;
    const accumulator = new Accumulator(() => now);
    now = 1000;
    accumulator.recordTimeUpdate(1, 1500);
    now = 1500;
    assert.equal(accumulator.forceFlush(1.5, 1500).delta, 1.5);
    now = 2000;
    assert.equal(accumulator.recordTimeUpdate(800, 1500).delta, 0);
    now = 2500;
    accumulator.recordTimeUpdate(800.5, 1500);
    now = 3000;
    accumulator.recordTimeUpdate(100, 1500);
    now = 3500;
    accumulator.recordTimeUpdate(100.5, 1500);
    assert.equal(accumulator.forceFlush().delta, 1);
  });

  test(`${platform}: buffering, duplicate updates and malformed timing add no time`, () => {
    let now = 0;
    const accumulator = new Accumulator(() => now);
    for (let i = 0; i < 20; i++) {
      now += 1000;
      accumulator.recordTimeUpdate(0, 1500);
    }
    accumulator.recordTimeUpdate(NaN, Infinity);
    accumulator.recordTimeUpdate(Infinity, 1500);
    assert.equal(accumulator.forceFlush().delta, 0);
    now += 1000;
    accumulator.recordTimeUpdate(1, 1500);
    assert.equal(accumulator.forceFlush().delta, 1);
  });
}

test('web Bunny timing accepts object and JSON payloads without fabricating invalid positions', () => {
  const timing = { seconds: 90, duration: 1500 };
  assert.deepEqual(parsePlayerTiming(timing), timing);
  assert.deepEqual(parsePlayerTiming(JSON.stringify(timing)), timing);
  assert.deepEqual(parsePlayerTiming({ seconds: 12, duration: 0 }), { seconds: 12, duration: 0 });
  assert.deepEqual(parsePlayerTiming({ seconds: 3, duration: Infinity }), { seconds: 3, duration: 0 });
  for (const invalid of ['bad json', null, {}, { seconds: -1, duration: 2 }]) {
    assert.equal(parsePlayerTiming(invalid), null);
  }
});

test('mobile Bunny bridge forwards object/JSON timing and pause/end events', () => {
  const handlers: Record<string, (value?: unknown) => void> = {};
  const messages: string[] = [];
  runInNewContext(BUNNY_PROGRESS_SCRIPT, {
    document: { getElementById: () => ({}) },
    playerjs: { Player: function () { return { on: (event: string, fn: typeof handlers[string]) => { handlers[event] = fn; } }; } },
    window: { ReactNativeWebView: { postMessage: (message: string) => messages.push(message) } },
  });
  handlers.timeupdate({ seconds: 3, duration: 1500 });
  handlers.timeupdate(JSON.stringify({ seconds: 6, duration: 1500 }));
  handlers.timeupdate('invalid');
  handlers.pause();
  handlers.ended();
  assert.deepEqual(messages.map((raw) => parsePlaybackMessage(raw)?.event), ['timeupdate', 'timeupdate', 'pause', 'ended']);
  assert.equal(parsePlaybackMessage(messages[1])?.seconds, 6);
  assert.equal(parsePlaybackMessage('{bad json'), null);
  assert.equal(parsePlaybackMessage('{"event":"timeupdate","seconds":1500,"duration":1500}'), null);
  assert.equal(parsePlaybackMessage('{"type":"ott-playback","event":"timeupdate","seconds":12,"duration":0}')?.seconds, 12);
});

test('mobile HTML5 WebView forwards the final position before pause/end and binds once', () => {
  const handlers: Record<string, () => void> = {};
  const messages: string[] = [];
  let listeners = 0;
  const video = {
    dataset: {}, currentTime: 1.5, duration: 1500,
    addEventListener: (event: string, fn: () => void) => { handlers[event] = fn; listeners++; },
  };
  const context = {
    document: { querySelector: () => video },
    window: { ReactNativeWebView: { postMessage: (message: string) => messages.push(message) } },
  };
  runInNewContext(WEB_VIDEO_PROGRESS_SCRIPT, context);
  runInNewContext(WEB_VIDEO_PROGRESS_SCRIPT, context);
  handlers.pause();
  video.currentTime = 1500;
  handlers.ended();
  assert.equal(listeners, 4);
  assert.deepEqual(messages.map((raw) => parsePlaybackMessage(raw)?.event), ['timeupdate', 'pause', 'timeupdate', 'ended']);
  assert.equal(parsePlaybackMessage(messages[2])?.seconds, 1500);
});

test('25-minute teacher playback persists the Watch Log and the daily activity ledger', async (t) => {
  // Stub only database I/O: exercise the real progress writer and Watch Log reader.
  const { default: mongoose } = await import('../backend/node_modules/mongoose/index.js');
  const { default: Progress } = await import('../backend/models/OttWatchProgress.js');
  const { default: Daily } = await import('../backend/models/OttDailyActivity.js');
  const { default: User } = await import('../backend/models/User.js');
  const { default: Teacher } = await import('../backend/models/Teacher.js');
  const { default: Content } = await import('../backend/models/Content.js');
  const { default: View } = await import('../backend/models/OttVideoView.js');
  const { upsertWatchProgress } = await import('../backend/services/ottService.js');
  const { getSchoolUsersOttWatchLog } = await import('../backend/services/ottUsageService.js');
  const teacherId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const schoolId = new mongoose.Types.ObjectId();
  const contentId = new mongoose.Types.ObjectId();
  let progress: any = null;
  let daily: any = null;
  const query = (value: any): any => ({
    select: () => query(value), sort: () => query(value), lean: async () => value,
    then: (resolve: any) => Promise.resolve(value).then(resolve),
  });
  t.mock.method(User, 'findById', (id: any) => query(String(id) === String(adminId) ? { schoolId } : null));
  t.mock.method(User, 'find', () => query([]));
  t.mock.method(Teacher, 'findById', () => query({ adminId }));
  t.mock.method(Teacher, 'find', () => query([{ _id: teacherId, fullName: 'Teacher' }]));
  t.mock.method(Content, 'find', () => query([{ _id: contentId, title: '25-minute lesson' }]));
  t.mock.method(Progress, 'findOne', () => query(progress ? { ...progress } : null));
  t.mock.method(Progress, 'findOneAndUpdate', (filter: any, update: any) => {
    progress = { _id: contentId, ...progress, ...filter, ...update.$set,
      watchTimeSeconds: (progress?.watchTimeSeconds || 0) + update.$inc.watchTimeSeconds };
    return query(progress);
  });
  t.mock.method(Progress, 'updateOne', async (_filter: any, update: any) => Object.assign(progress, update.$set));
  t.mock.method(Progress, 'find', () => query([progress]));
  t.mock.method(View, 'find', () => query([]));
  t.mock.method(Daily, 'findOneAndUpdate', async (filter: any, update: any) => {
    daily = { ...daily, ...filter, ...update.$setOnInsert,
      watchSeconds: (daily?.watchSeconds || 0) + update.$inc.watchSeconds };
    return daily;
  });
  let now = 0;
  const accumulator = new MobileAccumulator(() => now);
  for (let seconds = 3; seconds <= 1500; seconds += 3) {
    now = seconds * 1000;
    const decision = accumulator.recordTimeUpdate(seconds, 1500);
    if (decision.shouldFlush) await upsertWatchProgress(teacherId, {
      contentId, positionSeconds: decision.positionSeconds, durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta, title: '25-minute lesson', playbackMode: 'stream',
    });
  }
  const report = await getSchoolUsersOttWatchLog(String(schoolId), { adminId });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].watchMinutes, 25);
  assert.equal(report.rows[0].progressPercent, 100);
  assert.equal(report.rows[0].completed, true);
  assert.equal(daily.watchSeconds, 1500);
  assert.equal(String(daily.schoolId), String(schoolId));
  assert.equal(daily.dayKey, new Date().toISOString().slice(0, 10));
  assert.ok(daily.watchSeconds >= 10 * 60, 'recorded day qualifies for Active Days');
});
