import test from 'node:test';
import assert from 'node:assert/strict';
import { assertStreamRefreshAllowed, STREAM_REFRESH_WINDOW_MS } from '../services/ottStreamService.js';

const now = Date.parse('2026-12-11T12:00:00Z');

test('S-02: refresh is allowed for a view started inside the window, even on the last allowed view', () => {
  const lastView = { totalViews: 2, maxViews: 2, lastViewedAt: new Date(now - 4 * 60 * 60 * 1000) };
  assert.doesNotThrow(() => assertStreamRefreshAllowed(lastView, now));
});

test('S-02: refresh is refused when no view has started', () => {
  for (const row of [null, { totalViews: 0, lastViewedAt: null }]) {
    assert.throws(() => assertStreamRefreshAllowed(row, now), (e) => e.status === 403 && e.code === 'STREAM_REFRESH_NOT_ALLOWED');
  }
});

test('S-02: a view older than eight hours may refresh after access is revalidated', () => {
  const row = { totalViews: 2, maxViews: 2, lastViewedAt: new Date(now - STREAM_REFRESH_WINDOW_MS - 1) };
  assert.deepEqual(assertStreamRefreshAllowed(row, now), { revalidate: true });
});
