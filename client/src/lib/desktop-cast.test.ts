import test from 'node:test';
import assert from 'node:assert/strict';
import { pickDesktopCastUrls, signedLinkExpiresSoon } from './desktop-cast.ts';

const q = '?token=t&expires=1800000000';

test('picks the 720p MP4 for the TV and keeps HLS as fallback; never the iframe or an LMS proxy URL', () => {
  const urls = pickDesktopCastUrls({
    castUrl: null,
    mp4Urls: [`https://vz.b-cdn.net/v/play_720p.mp4${q}`],
    hlsUrl: `https://vz.b-cdn.net/v/playlist.m3u8${q}`,
    nativePlaybackUrl: 'https://iframe.mediadelivery.net/embed/1/v',
  });
  assert.deepEqual(urls, {
    url: `https://vz.b-cdn.net/v/play_720p.mp4${q}`,
    fallbackUrl: `https://vz.b-cdn.net/v/playlist.m3u8${q}`,
    posterUrl: null,
  });
  assert.equal(pickDesktopCastUrls({ nativePlaybackUrl: 'https://api.example/api/student/ott/x' }), null);
  assert.equal(pickDesktopCastUrls({ hlsUrl: 'http://insecure.example/playlist.m3u8' }), null);
  assert.deepEqual(pickDesktopCastUrls({ hlsUrl: `https://vz.b-cdn.net/v/playlist.m3u8${q}` }), {
    url: `https://vz.b-cdn.net/v/playlist.m3u8${q}`,
    fallbackUrl: null,
    posterUrl: null,
  });
});

test('G5: the video thumbnail goes to the TV as its picture; only https', () => {
  const base = { hlsUrl: `https://vz.b-cdn.net/v/playlist.m3u8${q}` };
  assert.equal(pickDesktopCastUrls({ ...base, thumbnailUrl: `https://vz.b-cdn.net/v/thumbnail.jpg${q}` })?.posterUrl, `https://vz.b-cdn.net/v/thumbnail.jpg${q}`);
  assert.equal(pickDesktopCastUrls({ ...base, thumbnailUrl: 'http://insecure.example/t.jpg' })?.posterUrl, null);
});

test('signed links within 10 minutes of expiry need renewing', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const at = (ms: number) => `https://vz.b-cdn.net/v/playlist.m3u8?token=a&expires=${Math.floor(ms / 1000)}`;
  assert.equal(signedLinkExpiresSoon(at(now + 5 * 60_000), now), true);
  assert.equal(signedLinkExpiresSoon(at(now + 60 * 60_000), now), false);
  assert.equal(signedLinkExpiresSoon('https://cdn.example/a.mp4', now), false);
});

import { mergeCastDevices, needsCastRefresh } from './desktop-cast.ts';

test('identity merge never trusts labels and stale fallbacks force renewal', () => {
  const tv = { deviceId: 'x', deviceName: 'TV' };
  const local = [{ id: 'lan', name: 'TV', verifiedDeviceId: 'x' }];
  assert.deepEqual(mergeCastDevices(local, [tv, tv, { ...tv, deviceId: 'y' }]).map(d => d.id), ['lan', 'cloud:y']);
  assert.ok(needsCastRefresh({ url: 'https://cdn/new', fallbackUrl: 'https://cdn/old?expires=1000000000' }));
});

test('mock relay contract only: separate sessions, same principal, no replay', () => {
  const sender = { user: 'a', network: 'cellular' };
  const receiver = { user: 'a', network: 'wifi', id: 'screen' };
  const received: string[] = [];
  let last = 0;
  function relay(principal: string, device: string, seq: number, command: string) {
    if (principal !== receiver.user || device !== receiver.id || seq <= last) return false;
    last = seq;
    received.push(command);
    return true;
  }
  const commands = ['LOAD_MEDIA','PLAY','PAUSE','SEEK','VOLUME','REFRESH_SIGNED_URL','STOP'];
  assert.equal(relay('other', receiver.id, 1, 'PLAY'), false);
  commands.forEach((cmd,i) => assert.ok(relay(sender.user, receiver.id, i+1, cmd)));
  assert.equal(relay(sender.user, receiver.id, 1, 'PLAY'), false);
  assert.deepEqual(received, commands);
});
