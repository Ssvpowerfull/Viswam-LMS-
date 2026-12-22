const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const {
  AVT,
  xmlText,
  parseSsdpResponse,
  parseDescription,
  discoverDlnaRenderers,
  parseDlnaTime,
  formatDlnaTime,
  DlnaSession,
  startRelay,
} = require('../electron/dlna-sender.cjs');
const { combineTvDiscovery } = require('../electron/cast-sender.cjs');

const DESC = `<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device>
<friendlyName>[TV] Samsung 7 Series (55)</friendlyName><UDN>uuid:abc</UDN><serviceList>
<service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/upnp/control/RenderingControl1</controlURL></service>
<service><serviceType>${AVT}</serviceType><controlURL>/upnp/control/AVTransport1</controlURL></service>
</serviceList></device></root>`;

test('SSDP reply and device description are read; control URLs stay on the TV that answered', () => {
  const r = parseSsdpResponse('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.0.126:9197/dmr\r\nST: x\r\n\r\n');
  assert.equal(r.location, 'http://192.168.0.126:9197/dmr');
  const d = parseDescription(DESC, 'http://192.168.0.126:9197/dmr');
  assert.equal(d.name, '[TV] Samsung 7 Series (55)');
  assert.equal(d.avtControl, 'http://192.168.0.126:9197/upnp/control/AVTransport1');
  assert.equal(d.rcControl, 'http://192.168.0.126:9197/upnp/control/RenderingControl1');
  const foreign = DESC.replace('/upnp/control/AVTransport1', 'http://evil.example/x');
  assert.equal(parseDescription(foreign, 'http://192.168.0.126:9197/dmr'), null, 'AVTransport on another host is refused');
  assert.equal(xmlText('<s:Envelope><u:Foo>a &amp; b</u:Foo></s:Envelope>', 'Foo'), 'a & b');
});

test('time helpers', () => {
  assert.equal(parseDlnaTime('0:00:41'), 41);
  assert.equal(parseDlnaTime('1:02:03.5'), 3723.5);
  assert.equal(parseDlnaTime('NOT_IMPLEMENTED'), null);
  assert.equal(formatDlnaTime(3723.9), '1:02:03');
});

test('discovery finds a renderer, ignores replies whose LOCATION is another host', async () => {
  const sockets = [];
  const createSocket = () => {
    const s = new EventEmitter();
    s.bind = (_p, _a, cb) => cb();
    s.send = () => {
      s.emit('message', Buffer.from('HTTP/1.1 200 OK\r\nLOCATION: http://192.168.0.126:9197/dmr\r\n\r\n'), { address: '192.168.0.126' });
      s.emit('message', Buffer.from('HTTP/1.1 200 OK\r\nLOCATION: http://8.8.8.8/dmr\r\n\r\n'), { address: '192.168.0.50' });
    };
    s.close = () => {};
    sockets.push(s);
    return s;
  };
  const asked = [];
  const early = [];
  const devices = await discoverDlnaRenderers({
    onFound: d => early.push(d.id),
    timeoutMs: 700,
    addresses: ['192.168.0.91'],
    createSocket,
    request: async (url) => (asked.push(url), { status: 200, body: DESC }),
  });
  assert.deepEqual(asked, ['http://192.168.0.126:9197/dmr']);
  assert.deepEqual(early, ['dlna:uuid:abc']);
  assert.equal(devices.length, 1);
  assert.equal(devices[0].id, 'dlna:uuid:abc');
  assert.equal(devices[0].kind, 'dlna');
  assert.equal(devices[0].host, '192.168.0.126');
});

function fakeTv(states) {
  const calls = [];
  const request = async (_url, { headers, body }) => {
    const action = /#(\w+)"/.exec(headers.SOAPACTION)[1];
    calls.push({ action, body });
    if (action === 'GetTransportInfo') return { status: 200, body: `<CurrentTransportState>${states.shift() || 'PLAYING'}</CurrentTransportState><CurrentTransportStatus>OK</CurrentTransportStatus>` };
    if (action === 'GetPositionInfo') return { status: 200, body: '<RelTime>0:00:05</RelTime><TrackDuration>0:00:41</TrackDuration>' };
    if (action === 'GetVolume') return { status: 200, body: '<CurrentVolume>20</CurrentVolume>' };
    return { status: 200, body: '' };
  };
  return { calls, request };
}

const DEVICE = { avtControl: 'http://tv/avt', rcControl: 'http://tv/rc' };

test('start sends the MP4 (escaped) not the HLS fallback, then plays and resumes position', async () => {
  const tv = fakeTv(['TRANSITIONING', 'PLAYING']);
  const s = new DlnaSession(DEVICE, { request: tv.request, pollMs: 10_000, createRelay: async () => null });
  const statuses = [];
  s.on('status', (x) => statuses.push(x));
  await s.start({ url: 'https://cdn/play_720p.mp4?token=a&expires=1', fallbackUrl: 'https://cdn/playlist.m3u8', title: 'A <b>', startTime: 30 });
  assert.deepEqual(tv.calls.map((c) => c.action), ['Stop', 'SetAVTransportURI', 'Play']);
  const set = tv.calls[1].body;
  assert.ok(set.includes('<CurrentURI>https://cdn/play_720p.mp4?token=a&amp;expires=1</CurrentURI>'));
  assert.ok(!set.includes('m3u8'));
  assert.ok(set.includes('A &amp;lt;b&amp;gt;'), 'title double-escaped inside the metadata');
  await s.poll();
  await s.poll();
  assert.ok(tv.calls.some((c) => c.action === 'Seek' && c.body.includes('<Target>0:00:30</Target>')));
  assert.deepEqual(statuses.map((x) => x.playerState), ['BUFFERING', 'BUFFERING', 'PLAYING']);
  assert.equal(statuses[2].duration, 41);
  s.close();
});

test('HLS-only video is refused; TV going idle after playing ends the session', async () => {
  const tv = fakeTv(['PLAYING', 'STOPPED', 'PLAYING', 'STOPPED', 'STOPPED']);
  const s = new DlnaSession(DEVICE, { request: tv.request, pollMs: 10_000, createRelay: async () => null });
  await assert.rejects(s.start({ url: 'https://cdn/playlist.m3u8' }), { code: 'LOAD_FAILED' });
  await s.start({ url: 'https://cdn/a.mp4' });
  const closed = [];
  s.on('closed', (x) => closed.push(x.reason));
  await s.poll();
  await s.poll();
  assert.deepEqual(closed, []);
  await s.poll();
  await s.poll();
  assert.deepEqual(closed, []);
  await s.poll();
  assert.deepEqual(closed, ['ENDED_ON_TV']);
});

test('controls map to AVTransport / RenderingControl; bad input refused', async () => {
  const tv = fakeTv([]);
  const s = new DlnaSession(DEVICE, { request: tv.request, pollMs: 10_000, createRelay: async () => null });
  await assert.rejects(s.control('pause'), { code: 'NOT_PLAYING' });
  await s.start({ url: 'https://cdn/a.mp4' });
  await s.control('pause');
  await s.control('seek', 75);
  await s.control('volume', 0.3);
  await assert.rejects(s.control('seek', -1), { code: 'BAD_REQUEST' });
  await assert.rejects(s.control('volume', 2), { code: 'BAD_REQUEST' });
  const tail = tv.calls.slice(3);
  assert.equal(tail[0].action, 'Pause');
  assert.ok(tail[1].body.includes('<Target>0:01:15</Target>'));
  assert.ok(tail[2].body.includes('<DesiredVolume>30</DesiredVolume>'));
  const closed = [];
  s.on('closed', (x) => closed.push(x.reason));
  await s.control('stop');
  assert.deepEqual(closed, ['STOPPED']);
});

test('combined scan: one side failing keeps the other; a TV on both is listed once as Chromecast', async () => {
  const cast = [{ id: 'c1', host: '10.0.0.5' }];
  const dlna = [{ id: 'dlna:x', host: '10.0.0.5' }, { id: 'dlna:y', host: '10.0.0.6' }];
  assert.deepEqual((await combineTvDiscovery(async () => cast, async () => dlna)()).map((t) => t.id), ['c1', 'dlna:y']);
  assert.deepEqual((await combineTvDiscovery(async () => { throw new Error('x'); }, async () => dlna)()).length, 2);
  await assert.rejects(combineTvDiscovery(async () => { throw new Error('a'); }, async () => { throw new Error('b'); })(), /a/);
});

test('relay: only the TV, only the secret path, only GET/HEAD; adds DLNA headers and passes Range through', async () => {
  const { Readable } = require('node:stream');
  const http = require('node:http');
  const seen = [];
  const upstream = async (source, opts) => {
    seen.push({ source, ...opts });
    const body = Readable.from([Buffer.from('abc')]);
    return Object.assign(body, { statusCode: 206, headers: { 'content-length': '3', 'content-range': 'bytes 0-2/99' } });
  };
  const get = (url, method = 'GET', headers = {}) => new Promise((resolve, reject) => {
    http.request(url, { method, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: b })); }).on('error', reject).end();
  });
  const relay = await startRelay({ source: 'https://cdn/a.mp4?token=x', tvHost: '127.0.0.1', bindAddress: '127.0.0.1', upstream });
  try {
    const ok = await get(relay.url, 'GET', { Range: 'bytes=0-2' });
    assert.equal(ok.status, 206);
    assert.equal(ok.body, 'abc');
    assert.match(ok.headers['contentfeatures.dlna.org'], /DLNA\.ORG_OP=01/);
    assert.equal(ok.headers['content-range'], 'bytes 0-2/99');
    assert.deepEqual(seen[0], { source: 'https://cdn/a.mp4?token=x', method: 'GET', range: 'bytes=0-2' });
    assert.equal((await get(relay.url.replace(/\/[0-9a-f]+\.mp4$/, '/other.mp4'))).status, 404);
    assert.equal((await get(relay.url, 'POST')).status, 405);
  } finally {
    relay.close();
  }
  const other = await startRelay({ source: 'https://cdn/a.mp4', tvHost: '10.9.9.9', bindAddress: '127.0.0.1', upstream });
  try {
    assert.equal((await get(other.url)).status, 403, 'any host but the TV is refused');
  } finally {
    other.close();
  }
});

test('preserves advertised AVTransport version for SOAP', () => {
  const v2 = AVT.slice(0, -1) + '2';
  const tv = parseDescription(DESC.replace(AVT, v2), 'http://192.168.0.126:9197/dmr');
  assert.equal(tv.avtService, v2);
});

test('unavailable volume stays unknown and supported mute uses RenderingControl', async () => {
  const tv = fakeTv([]);
  const s = new DlnaSession(DEVICE, { request: async () => ({status: 500, body: ''}) });
  await s.pollVolume();
  assert.equal(s.volume, null);
  s.request = (url, opts) => opts.body.includes('u:GetMute') ?
    Promise.resolve({status:200, body:'<CurrentMute>0</CurrentMute>'}) : tv.request(url, opts);
  await s.pollVolume();
  assert.deepEqual(s.volume, {level:0.2, muted:false});
  await s.control('mute', true);
  assert.match(tv.calls.at(-1).body, /<DesiredMute>1<\/DesiredMute>/);
  s.close();
});
test('cancel closes discovery sockets immediately', async () => {
  const abort = new AbortController();
  const socket = new EventEmitter();
  let closed = false;
  socket.bind = () => {};
  socket.close = () => { closed = true; };
  const pending = discoverDlnaRenderers({ signal: abort.signal, addresses:['10.0.0.2'], createSocket: () => socket });
  abort.abort();
  await pending;
  assert.equal(closed,true);
});
