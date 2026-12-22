const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { EventEmitter } = require('node:events');
const { NS, encodeMessage, decodeMessage, frame, createFrameParser } = require('../electron/cast-protocol.cjs');
const {
  SERVICE,
  createDiscoveryState,
  collectCastRecords,
  castDevicesFrom,
  discoverCastDevices,
  CastSession,
  registerCastIpc,
  canReachCastDevice,
  createRememberingDiscovery,
} = require('../electron/cast-sender.cjs');

test('CastMessage round-trips and always writes the required zero enums', () => {
  const buf = encodeMessage({ sourceId: 'sender-0', destinationId: 'receiver-0', namespace: NS.receiver, data: { type: 'LAUNCH', requestId: 1 } });
  assert.deepEqual([...buf.subarray(0, 2)], [0x08, 0x00]); // protocol_version = 0, present
  assert.ok(buf.includes(Buffer.from([0x28, 0x00]))); // payload_type = 0, present
  const msg = decodeMessage(buf);
  assert.equal(msg.sourceId, 'sender-0');
  assert.equal(msg.destinationId, 'receiver-0');
  assert.equal(msg.namespace, NS.receiver);
  assert.deepEqual(msg.data, { type: 'LAUNCH', requestId: 1 });
});

test('frame parser handles split and joined frames, rejects oversize frames', () => {
  const got = [];
  const parse = createFrameParser((m) => got.push(m.data.n));
  const a = frame(encodeMessage({ sourceId: 's', destinationId: 'd', namespace: NS.media, data: { n: 1 } }));
  const b = frame(encodeMessage({ sourceId: 's', destinationId: 'd', namespace: NS.media, data: { n: 2 } }));
  const both = Buffer.concat([a, b]);
  parse(both.subarray(0, 3));
  parse(both.subarray(3, a.length + 5));
  parse(both.subarray(a.length + 5));
  assert.deepEqual(got, [1, 2]);
  const huge = Buffer.alloc(4);
  huge.writeUInt32BE(70 * 1024, 0);
  assert.throws(() => createFrameParser(() => {})(huge), /too large/);
});

const chromecastRecords = [
  { type: 'PTR', name: SERVICE, data: 'Chromecast-abc._googlecast._tcp.local' },
  { type: 'SRV', name: 'Chromecast-abc._googlecast._tcp.local', data: { port: 8009, target: 'abc.local' } },
  { type: 'TXT', name: 'Chromecast-abc._googlecast._tcp.local', data: [Buffer.from('id=abc123'), Buffer.from('fn=Classroom TV')] },
  { type: 'A', name: 'abc.local', data: '192.168.1.40' },
];

test('discovery turns PTR/SRV/TXT/A records into a named device', () => {
  const state = createDiscoveryState();
  collectCastRecords(state, chromecastRecords.slice(0, 1));
  assert.deepEqual(castDevicesFrom(state), [], 'PTR alone is not enough');
  collectCastRecords(state, chromecastRecords.slice(1));
  assert.deepEqual(castDevicesFrom(state), [{ id: 'abc123', name: 'Classroom TV', host: '192.168.1.40', port: 8009 }]);
});

test('discovery asks for missing records when a TV answers with PTR only', async () => {
  const fake = new EventEmitter();
  const queries = [];
  fake.query = (q) => {
    queries.push(q.questions[0]);
    const { name, type } = q.questions[0];
    setImmediate(() => {
      if (type === 'PTR') fake.emit('response', { answers: [chromecastRecords[0]] });
      if (type === 'SRV') fake.emit('response', { answers: [chromecastRecords[1]], additionals: [chromecastRecords[3]] });
      if (type === 'TXT') fake.emit('response', { answers: [chromecastRecords[2]] });
      void name;
    });
  };
  fake.destroy = () => {};
  const devices = await discoverCastDevices({ timeoutMs: 50, addresses: ['10.0.0.2'], createMdns: () => fake });
  assert.deepEqual(devices.map((d) => d.name), ['Classroom TV']);
  assert.deepEqual(queries.map((q) => q.type).sort(), ['PTR', 'SRV', 'TXT']);
});

function fakeAdapter({ answers = null, fails = false } = {}) {
  const fake = new EventEmitter();
  fake.query = (q) => setImmediate(() => {
    if (fails) fake.emit('error', new Error('EADDRNOTAVAIL'));
    else if (answers && q.questions[0].type === 'PTR') fake.emit('response', { answers: chromecastRecords.slice(0, 1), additionals: answers });
  });
  fake.destroy = () => {};
  return fake;
}

test('discovery scans every adapter; one failing adapter (VPN, Hyper-V) does not stop it', async () => {
  const byAddress = {
    '172.20.0.1': fakeAdapter({ fails: true }),
    '192.168.1.10': fakeAdapter({ answers: chromecastRecords.slice(1) }),
  };
  const devices = await discoverCastDevices({
    timeoutMs: 50,
    addresses: Object.keys(byAddress),
    createMdns: (address) => byAddress[address],
  });
  assert.deepEqual(devices.map((d) => d.host), ['192.168.1.40']);
});

test('discovery reports DISCOVERY_FAILED when every adapter fails', async () => {
  await assert.rejects(
    discoverCastDevices({ timeoutMs: 500, addresses: ['a', 'b'], createMdns: () => fakeAdapter({ fails: true }) }),
    { code: 'DISCOVERY_FAILED' },
  );
});

/** A fake Cast TV speaking the real framing over plain TCP. */
function startFakeTv({ failUrls = [], pingOnConnect = false } = {}) {
  const seen = [];
  const server = net.createServer((socket) => {
    const reply = (msg, data) => socket.write(frame(encodeMessage({
      sourceId: msg.destinationId, destinationId: msg.sourceId, namespace: msg.namespace, data,
    })));
    const parse = createFrameParser((msg) => {
      const d = msg.data || {};
      seen.push({ ns: msg.namespace, type: d.type, dest: msg.destinationId, streamType: d.media?.streamType, url: d.media?.contentId, currentTime: d.currentTime, images: d.media?.metadata?.images, volume: d.volume });
      if (d.type === 'CONNECT' && msg.destinationId === 'receiver-0' && pingOnConnect) {
        socket.write(frame(encodeMessage({ sourceId: 'receiver-0', destinationId: 'sender-0', namespace: NS.heartbeat, data: { type: 'PING' } })));
      }
      if (d.type === 'LAUNCH') {
        reply(msg, { type: 'RECEIVER_STATUS', requestId: d.requestId, status: { applications: [{ appId: d.appId, transportId: 'web-1', sessionId: 'sess-1' }], volume: { level: 0.4, muted: false } } });
      } else if (d.type === 'LOAD') {
        if (failUrls.some((u) => d.media.contentId.includes(u))) {
          // Real TVs broadcast IDLE/ERROR as well as answering LOAD_FAILED.
          reply(msg, { type: 'MEDIA_STATUS', requestId: 0, status: [{ mediaSessionId: 6, playerState: 'IDLE', idleReason: 'ERROR' }] });
          reply(msg, { type: 'LOAD_FAILED', requestId: d.requestId });
        }
        else reply(msg, { type: 'MEDIA_STATUS', requestId: d.requestId, status: [{ mediaSessionId: 7, playerState: 'BUFFERING' }] });
      } else if (d.type === 'PAUSE' || d.type === 'PLAY') {
        reply(msg, { type: 'MEDIA_STATUS', requestId: d.requestId, status: [{ mediaSessionId: d.mediaSessionId, playerState: d.type === 'PAUSE' ? 'PAUSED' : 'PLAYING' }] });
      } else if (d.type === 'SEEK') {
        reply(msg, { type: 'MEDIA_STATUS', requestId: d.requestId, status: [{ mediaSessionId: d.mediaSessionId, playerState: 'PLAYING', currentTime: d.currentTime, media: { duration: 120 } }] });
      } else if (d.type === 'SET_VOLUME') {
        reply(msg, { type: 'RECEIVER_STATUS', requestId: d.requestId, status: { applications: [{ appId: 'CC1AD845', transportId: 'web-1', sessionId: 'sess-1' }], volume: { level: d.volume.level, muted: false } } });
      } else if (d.type === 'STOP') {
        reply(msg, { type: 'RECEIVER_STATUS', requestId: d.requestId, status: { applications: [] } });
      }
    });
    socket.on('data', parse);
    server.tvError = () => socket.write(frame(encodeMessage({
      sourceId: 'web-1', destinationId: 'sender-0', namespace: NS.media,
      data: { type: 'MEDIA_STATUS', requestId: 0, status: [{ mediaSessionId: 7, playerState: 'IDLE', idleReason: 'ERROR' }] },
    })));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, seen, port: server.address().port })));
}

const plainTcp = (port) => ({ host: '127.0.0.1', port, connect: (o) => net.connect(o), connectEvent: 'connect', timeoutMs: 2000 });

test('session launches the media receiver, loads, pauses, answers PING and reports TV errors', async () => {
  const tv = await startFakeTv({ pingOnConnect: true });
  const session = new CastSession(plainTcp(tv.port));
  const statuses = [];
  session.on('status', (s) => statuses.push(s));
  await session.start({ url: 'https://vz.example/v/play_720p.mp4?token=t&expires=9', title: 'Lesson' });
  await session.control('pause');
  tv.server.tvError();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(tv.seen.some((m) => m.ns === NS.heartbeat && m.type === 'PONG'), 'answers the TV PING');
  assert.deepEqual(tv.seen.filter((m) => m.type === 'CONNECT').map((m) => m.dest), ['receiver-0', 'web-1']);
  assert.equal(tv.seen.find((m) => m.type === 'LOAD').streamType, 'BUFFERED');
  assert.ok(statuses.some((s) => s.playerState === 'PAUSED'));
  assert.ok(statuses.some((s) => s.idleReason === 'ERROR'), 'TV error reaches the app');
  const closed = new Promise((r) => session.once('closed', r));
  await session.control('stop');
  assert.equal((await closed).reason, 'STOPPED');
  tv.server.close();
});

test('NEW-CAST-01: the TV starts at the given time, seeks, and reports its position and length', async () => {
  const tv = await startFakeTv();
  const session = new CastSession(plainTcp(tv.port));
  const statuses = [];
  session.on('status', (s) => statuses.push(s));
  await session.start({ url: 'https://vz.example/v/play_720p.mp4', title: 'Lesson', startTime: 42.5 });
  assert.equal(tv.seen.find((m) => m.type === 'LOAD').currentTime, 42.5);
  await session.control('seek', 70);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(tv.seen.find((m) => m.type === 'SEEK').currentTime, 70);
  const last = statuses.at(-1);
  assert.equal(last.currentTime, 70);
  assert.equal(last.duration, 120);
  await assert.rejects(session.control('seek', -1), { code: 'BAD_REQUEST' });
  await session.control('stop');
  tv.server.close();
});

test('G5/G3: the TV gets the video picture; TV volume is reported and can be set', async () => {
  const tv = await startFakeTv();
  const session = new CastSession(plainTcp(tv.port));
  const volumes = [];
  session.on('volume', (v) => volumes.push(v));
  await session.start({ url: 'https://vz.example/v/play_720p.mp4', title: 'Lesson', posterUrl: 'https://vz.example/v/thumbnail.jpg' });
  assert.deepEqual(tv.seen.find((m) => m.type === 'LOAD').images, [{ url: 'https://vz.example/v/thumbnail.jpg' }]);
  assert.deepEqual(volumes[0], { level: 0.4, muted: false }, 'volume from the TV on connect');
  await session.control('volume', 0.65);
  assert.deepEqual(tv.seen.find((m) => m.type === 'SET_VOLUME').volume, { level: 0.65 });
  assert.deepEqual(volumes.at(-1), { level: 0.65, muted: false });
  await assert.rejects(session.control('volume', 2), { code: 'BAD_REQUEST' });
  await session.control('stop');
  tv.server.close();
});

test('a load without a picture sends no images', async () => {
  const tv = await startFakeTv();
  const session = new CastSession(plainTcp(tv.port));
  await session.start({ url: 'https://vz.example/v/play_720p.mp4', title: 'Lesson' });
  assert.equal(tv.seen.find((m) => m.type === 'LOAD').images, undefined);
  await session.control('stop');
  tv.server.close();
});

test('session falls back to HLS (BUFFERED then LIVE) and fails with LOAD_FAILED when nothing loads', async () => {
  const tv = await startFakeTv({ failUrls: ['play_720p', 'playlist.m3u8'] });
  const session = new CastSession(plainTcp(tv.port));
  await assert.rejects(
    session.start({ url: 'https://vz.example/v/play_720p.mp4', fallbackUrl: 'https://vz.example/v/playlist.m3u8' }),
    { code: 'LOAD_FAILED' },
  );
  assert.deepEqual(
    tv.seen.filter((m) => m.type === 'LOAD').map((m) => `${m.url.split('/').pop()}:${m.streamType}`),
    ['play_720p.mp4:BUFFERED', 'playlist.m3u8:BUFFERED', 'playlist.m3u8:LIVE'],
  );
  session.close();
  tv.server.close();
});

test('a failed first URL then a working fallback reports no TV error', async () => {
  const tv = await startFakeTv({ failUrls: ['play_720p'] });
  const session = new CastSession(plainTcp(tv.port));
  const statuses = [];
  session.on('status', (s) => statuses.push(s));
  await session.start({ url: 'https://vz.example/v/play_720p.mp4', fallbackUrl: 'https://vz.example/v/playlist.m3u8' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(tv.seen.filter((m) => m.type === 'LOAD').at(-1).url, 'https://vz.example/v/playlist.m3u8');
  assert.ok(!statuses.some((s) => s.idleReason === 'ERROR'), 'the rejected first URL must not surface as TV_ERROR');
  session.close();
  tv.server.close();
});

test('session reports CONNECT_FAILED when the TV is unreachable', async () => {
  const tv = await startFakeTv();
  const { port } = tv;
  await new Promise((r) => tv.server.close(r));
  await assert.rejects(new CastSession(plainTcp(port)).start({ url: 'https://x.example/a.mp4' }), { code: 'CONNECT_FAILED' });
});

test('IPC only casts to scanned devices and only https media', async () => {
  const handlers = new Map();
  const ipcMain = { handle: (name, fn) => handlers.set(name, fn) };
  const started = [];
  registerCastIpc({
    trusted: event => !event?.foreign,
    ipcMain,
    discover: async () => [{ id: 'tv1', name: 'Classroom TV', host: '10.0.0.5', port: 8009 }],
    createSession: (device) => {
      const s = new EventEmitter();
      s.start = async (media) => started.push({ device, media });
      s.control = async () => {};
      s.close = () => {};
      return s;
    },
  });
  assert.equal((await handlers.get('viswam-cast:discover')({ foreign: true })).code, 'FORBIDDEN');
  const event = { sender: { isDestroyed: () => false, send: () => {} } };
  assert.deepEqual(await handlers.get('viswam-cast:discover')(), { ok: true, devices: [{ id: 'tv1', name: 'Classroom TV' }] });
  assert.equal((await handlers.get('viswam-cast:start')(event, '10.0.0.9', { url: 'https://a/b.mp4' })).code, 'UNKNOWN_DEVICE');
  assert.equal((await handlers.get('viswam-cast:start')(event, 'tv1', { url: 'http://a/b.mp4' })).code, 'BAD_MEDIA_URL');
  assert.equal((await handlers.get('viswam-cast:start')(event, 'tv1', { url: 'https://a/b.mp4', fallbackUrl: 'file:///c' })).code, 'BAD_MEDIA_URL');
  assert.deepEqual(await handlers.get('viswam-cast:start')(event, 'tv1', { url: 'https://a/b.mp4', title: 'L' }), { ok: true, deviceName: 'Classroom TV' });
  assert.equal(started.length, 1);
  assert.equal(started[0].device.host, '10.0.0.5');
  assert.equal(started[0].media.posterUrl, null, 'no picture given');
  await handlers.get('viswam-cast:start')(event, 'tv1', { url: 'https://a/b.mp4', posterUrl: 'http://a/t.jpg' });
  assert.equal(started[1].media.posterUrl, null, 'a non-https picture is dropped, the cast still starts');
  await handlers.get('viswam-cast:start')(event, 'tv1', { url: 'https://a/b.mp4', posterUrl: 'https://a/t.jpg' });
  assert.equal(started[2].media.posterUrl, 'https://a/t.jpg');
});

test('a TV found once is still offered when a later scan finds none but it answers directly', async () => {
  const files = new Map();
  const fs = { readFileSync: (f) => { if (!files.has(f)) throw new Error('ENOENT'); return files.get(f); }, writeFileSync: (f, v) => files.set(f, v) };
  const tvA = { id: 'a', name: 'Android TV', host: '10.0.0.5', port: 8009 };
  let scan = [tvA];
  const reachable = new Set(['10.0.0.5']);
  const discover = createRememberingDiscovery({
    discover: async () => scan,
    file: 'tvs.json',
    fs,
    reach: async (d) => reachable.has(d.host),
  });
  assert.deepEqual(await discover(), [tvA]);
  scan = [];
  assert.deepEqual(await discover(), [tvA], 'remembered TV that still answers');
  // Same TV saved under an older id: offered once.
  files.set('tvs.json', JSON.stringify([tvA, { ...tvA, id: 'old-id' }]));
  assert.deepEqual(await discover(), [tvA], 'one entry per address');
  reachable.clear();
  assert.deepEqual(await discover(), [], 'a remembered TV that is off is not offered');
});

test('canReachCastDevice: true for a listening port, false for a closed one', async () => {
  const server = net.createServer((sock) => sock.end());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const plain = (o, cb) => { const sock = net.connect(o, cb); return sock; };
  assert.equal(await canReachCastDevice({ host: '127.0.0.1', port }, { connect: plain }), true);
  server.close();
  await new Promise((r) => server.once('close', r));
  assert.equal(await canReachCastDevice({ host: '127.0.0.1', port }, { connect: plain, timeoutMs: 500 }), false);
});
