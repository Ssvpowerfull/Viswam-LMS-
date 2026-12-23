import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshDelayMs } from './ott-link-expiry.ts';

test('renews about ten minutes before a four-hour expiry', () => {
  const now = Date.parse('2026-12-23T00:00:00Z');
  const expires = Math.floor(now / 1000) + 4 * 60 * 60;
  const delay = refreshDelayMs(`https://cdn.example/video.mp4?expires=${expires}`, now);
  assert.equal(delay, 4 * 60 * 60 * 1000 - 10 * 60 * 1000);
});

test('uses a proportional margin for short-lived links', () => {
  const now = Date.parse('2026-12-23T00:00:00Z');
  const expires = Math.floor(now / 1000) + 20 * 60;
  const delay = refreshDelayMs(`https://cdn.example/video.mp4?token=abc&expires=${expires}`, now);
  assert.ok(delay != null && delay < 20 * 60 * 1000);
  assert.ok(delay != null && delay >= 5_000);
});
