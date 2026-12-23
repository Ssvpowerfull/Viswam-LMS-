const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const RANGE_RE = /^bytes=(\d*)-(\d*)$/;

function lanAddress() {
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) return entry.address;
    }
  }
  return null;
}

function serveFile(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.writeHead(404);
    res.end();
    return;
  }
  const size = stat.size;
  const range = req.headers.range;
  if (range) {
    const match = RANGE_RE.exec(String(range).trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : size - 1;
      if (Number.isFinite(start) && start >= 0 && start < size) {
        const safeEnd = Math.min(Number.isFinite(end) ? end : size - 1, size - 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${safeEnd}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': safeEnd - start + 1,
          'Content-Type': 'video/mp4',
          'Cache-Control': 'no-store',
        });
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(filePath, { start, end: safeEnd }).pipe(res);
        return;
      }
    }
  }
  res.writeHead(200, {
    'Content-Length': size,
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

function createOfflineCastServer() {
  let server = null;
  let session = null;

  function close() {
    const current = server;
    server = null;
    session = null;
    if (current) current.close();
  }

  function start({ filePath, receiverHost = null }) {
    close();
    const token = crypto.randomBytes(24).toString('hex');
    const route = `/cast/${token}.mp4`;
    const host = lanAddress();
    if (!host) return Promise.reject(Object.assign(new Error('NO_LAN'), { code: 'NO_LAN' }));
    return new Promise((resolve, reject) => {
      server = http.createServer((req, res) => {
        const remote = String(req.socket.remoteAddress || '').replace('::ffff:', '');
        if (receiverHost && remote !== receiverHost && remote !== '127.0.0.1') {
          res.writeHead(403);
          res.end();
          return;
        }
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        if (url.pathname !== route || (req.method !== 'GET' && req.method !== 'HEAD')) {
          res.writeHead(404);
          res.end();
          return;
        }
        serveFile(req, res, filePath);
      });
      server.on('error', reject);
      server.listen(0, '0.0.0.0', () => {
        session = { token, route, filePath: path.normalize(filePath) };
        resolve({ url: `http://${host}:${server.address().port}${route}` });
      });
    });
  }

  return { start, close, current: () => session };
}

module.exports = { createOfflineCastServer, lanAddress, serveFile };
