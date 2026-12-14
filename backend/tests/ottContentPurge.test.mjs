import test from 'node:test';
import assert from 'node:assert/strict';
import { purgeOttContentMedia } from '../services/ottContentPurge.js';

const doc = { _id: 'a', fileUrl: '/uploads/content/v.mp4', downloadUrl: '/uploads/content/v.mp4', streamVideoId: 'guid-1', storageProvider: '' };

function fakes({ shared = () => false, failStored = false } = {}) {
  const calls = [];
  return {
    calls,
    deps: {
      isShared: async (_d, filter) => shared(filter),
      deleteStored: async (arg) => { calls.push(['file', arg.fileUrl || arg.storageKey]); if (failStored) throw new Error('disk'); },
      deleteStream: async (id) => { calls.push(['stream', id]); },
    },
  };
}

test('deletes the file once, then the Bunny stream (F-9)', async () => {
  const f = fakes();
  const deleted = await purgeOttContentMedia(doc, f.deps);
  assert.deepEqual(f.calls, [['file', '/uploads/content/v.mp4'], ['stream', 'guid-1']]);
  assert.deepEqual(deleted, ['file:/uploads/content/v.mp4', 'stream:guid-1']);
});

test('keeps copies another video still uses', async () => {
  const f = fakes({ shared: (filter) => Boolean(filter.streamVideoId) });
  await purgeOttContentMedia(doc, f.deps);
  assert.deepEqual(f.calls, [['file', '/uploads/content/v.mp4']]);
});

test('a failed file delete stops before Bunny, so nothing is half-done silently', async () => {
  const f = fakes({ failStored: true });
  await assert.rejects(purgeOttContentMedia(doc, f.deps), /disk/);
  assert.deepEqual(f.calls, [['file', '/uploads/content/v.mp4']]);
});

test('Spaces copy is deleted by its key; remote URLs are not treated as local files', async () => {
  const f = fakes();
  await purgeOttContentMedia({ _id: 'b', fileUrl: 'https://x.example/content/v.mp4', storageProvider: 'spaces', storageKey: 'content/v.mp4', streamVideoId: '' }, f.deps);
  assert.deepEqual(f.calls, [['file', 'content/v.mp4']]);
});
