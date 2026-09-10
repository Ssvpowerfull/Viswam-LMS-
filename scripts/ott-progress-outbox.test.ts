import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WatchProgressOutbox, createWatchSession, type QueuedWatch } from '../client/src/lib/ott/progress-outbox.ts';
import { WatchProgressOutbox as MobileOutbox } from '../mobile/src/lib/ott/progress-outbox.ts';

for (const [name, Outbox] of [['web', WatchProgressOutbox], ['mobile', MobileOutbox]] as const) {
  test(`${name}: offline snapshots survive restart, merge watch time, and wait for their own login`, async () => {
    let stored: QueuedWatch[] = [], owner = 'teacher-a', online = false;
    const received: QueuedWatch[] = [];
    const io = { read: async () => structuredClone(stored), write: async (rows: QueuedWatch[]) => { stored = structuredClone(rows); }, owner: async () => owner,
      send: async (entry: QueuedWatch) => { if (!online) return false; received.push(entry); return true; } };
    const receipt = createWatchSession();
    const entry = (seconds: number): QueuedWatch => ({ owner: 'teacher-a', audience: 'teacher', payload: { contentId: 'video', positionSeconds: seconds, durationSeconds: 3000, playbackMode: 'download', ...receipt(seconds, new Date('2026-06-22T10:00:00Z')) } });
    const outbox = new Outbox(io);
    await outbox.enqueue(entry(600)); await outbox.flush();
    await outbox.enqueue(entry(900)); await outbox.flush();
    assert.equal(stored.length, 1);
    assert.equal(stored[0].payload.sessionWatchSeconds, 1500);
    owner = 'teacher-b'; online = true;
    const restarted = new Outbox(io);
    await restarted.flush();
    assert.equal(received.length, 0);
    assert.equal(stored.length, 1);
    owner = 'teacher-a'; await restarted.flush();
    assert.equal(received.length, 1);
    assert.equal(received[0].payload.sessionWatchSeconds, 1500);
    assert.equal(received[0].payload.watchedAt.slice(0, 7), '2026-06');
    assert.equal(stored.length, 0);
  });

  test(`${name}: an acknowledgment for an older snapshot cannot discard newer saved progress`, async () => {
    let stored: QueuedWatch[] = [], release!: () => void;
    const received: number[] = [];
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const outbox = new Outbox({ read: async () => structuredClone(stored), write: async (rows) => { stored = structuredClone(rows); }, owner: async () => 'a',
      send: async (entry) => { received.push(entry.payload.sessionWatchSeconds); if (received.length === 1) await pending; return true; } });
    const entry = (seconds: number): QueuedWatch => ({ owner: 'a', audience: 'teacher', payload: { contentId: 'v', positionSeconds: seconds, durationSeconds: 3000, watchSessionId: 'stable-session', sessionWatchSeconds: seconds, watchedAt: '2026-06-22T10:00:00Z' } });
    await outbox.enqueue(entry(60));
    await outbox.enqueue(entry(120));
    release(); await outbox.flush();
    assert.equal(received.at(-1), 120);
    assert.equal(stored.length, 0);
  });
}

test('cumulative watch receipts reset at the UTC day boundary', () => {
  const receipt = createWatchSession();
  assert.equal(receipt(90, new Date('2026-06-30T23:59:59Z')).sessionWatchSeconds, 90);
  assert.equal(receipt(30, new Date('2026-07-01T00:00:15Z')).sessionWatchSeconds, 30);
  assert.equal(receipt(15, new Date('2026-07-01T00:00:30Z')).sessionWatchSeconds, 45);
});

for (const [name, Outbox] of [['web', WatchProgressOutbox], ['mobile', MobileOutbox]] as const) {
  test(`${name}: one snapshot the server keeps refusing does not block the others`, async () => {
    let stored: QueuedWatch[] = [];
    const received: string[] = [];
    const outbox = new Outbox({ read: async () => structuredClone(stored), write: async (rows) => { stored = structuredClone(rows); }, owner: async () => 'a',
      send: async (entry) => { if (entry.payload.contentId === 'broken') return false; received.push(entry.payload.contentId); return true; } });
    const entry = (contentId: string): QueuedWatch => ({ owner: 'a', audience: 'teacher', payload: { contentId, positionSeconds: 30, durationSeconds: 3000, watchSessionId: `session-${contentId}`, sessionWatchSeconds: 30, watchedAt: '2026-06-22T10:00:00Z' } });
    stored = [entry('broken'), entry('first'), entry('second')];
    await outbox.flush();
    assert.deepEqual(received, ['first', 'second']);
    assert.deepEqual(stored.map((row) => row.payload.contentId), ['broken']);
  });
}
