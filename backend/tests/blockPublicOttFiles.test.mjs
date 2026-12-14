import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadVideoBasename } from '../middleware/blockPublicOttFiles.js';

test('every spelling of an uploaded video path resolves to its file name (S-3)', () => {
  const name = 'content-1-2.mp4';
  for (const p of ['/content/content-1-2.mp4', '//content/content-1-2.mp4', '/content/./content-1-2.mp4',
    '/content/%63ontent-1-2.mp4', '/content/content-1-2%2emp4', '/content\\content-1-2.mp4']) {
    assert.equal(uploadVideoBasename(p), name, p);
  }
  assert.equal(uploadVideoBasename('/content/CONTENT-1-2.MP4'), 'CONTENT-1-2.MP4');
});

test('non-video uploads are left alone', () => {
  for (const p of ['/content/thumbnails/a.jpg', '/files/report.pdf', '/content/sub.vtt', '/%E0%A4%A']) {
    assert.equal(uploadVideoBasename(p), null, p);
  }
});
