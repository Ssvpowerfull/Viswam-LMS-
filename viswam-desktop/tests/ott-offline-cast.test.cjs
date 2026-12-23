const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { createOfflineCastServer } = require('../electron/ott-offline-cast.cjs');

test('offline cast server supports range requests and closes the endpoint', async () => {
  const file = path.join(os.tmpdir(), `skillhour-cast-${Date.now()}.mp4`);
  fs.writeFileSync(file, Buffer.alloc(64, 7));
  const cast = createOfflineCastServer();
  const started = await cast.start({ filePath: file });
  const url = new URL(started.url);
  assert.equal(url.protocol, 'http:');
  assert.match(url.pathname, /^\/cast\/[a-f0-9]+\.mp4$/);
  const ranged = await new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: url.port, path: url.pathname, headers: { Range: 'bytes=0-7' } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, length: Buffer.concat(chunks).length, range: res.headers['content-range'] }));
    }).on('error', reject);
  });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.length, 8);
  assert.match(String(ranged.range), /^bytes 0-7\/64$/);
  cast.close();
  await assert.rejects(() => new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: url.port, path: url.pathname }, resolve).on('error', reject);
  }));
  fs.unlinkSync(file);
});
