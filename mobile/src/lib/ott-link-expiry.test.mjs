import test from 'node:test';
import assert from 'node:assert/strict';
import { signedLinkExpiresSoon } from './ott-link-expiry.ts';

const now = Date.parse('2026-12-11T12:00:00Z');
const at = (ms) => `https://vz-x.b-cdn.net/v/playlist.m3u8?token=abc&expires=${Math.floor(ms / 1000)}`;

test('S-02: a link expiring within 10 minutes (or already expired) needs a refresh', () => {
  assert.equal(signedLinkExpiresSoon(at(now + 5 * 60 * 1000), now), true);
  assert.equal(signedLinkExpiresSoon(at(now - 1000), now), true);
});

test('S-02: a fresh signed link or an unsigned link does not', () => {
  assert.equal(signedLinkExpiresSoon(at(now + 3 * 60 * 60 * 1000), now), false);
  assert.equal(signedLinkExpiresSoon('https://cdn.example/video.mp4', now), false);
  assert.equal(signedLinkExpiresSoon(null, now), false);
});
