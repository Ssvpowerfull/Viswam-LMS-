const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function makeCastHarness({ origin = 'http://192.168.1.12:4567', exists = true, startGate } = {}) {
  const servers = [];
  class Server {
    constructor(options) { this.options = options; this.origin = ''; this.stops = 0; servers.push(this); }
    async start() { if (startGate) await startGate; this.origin = origin; return origin; }
    async stop() { this.stops++; }
  }
  const filename = path.resolve(__dirname, '../src/lib/ott-offline-cast.ts');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  const mocks = {
    'expo-file-system/legacy': { getInfoAsync: async () => ({ exists }) },
    '@/src/lib/ott-cast-media': { isGoogleCastNativeAvailable: () => true },
    // the real package ships Flow/ESM source that plain node cannot load; these tests never reach a Cast session
    'react-native-google-cast': { default: {} },
    '@dr.pogodin/react-native-static-server': { default: Server },
    // Deliberately no legacy NativeModules: the server is a TurboModule.
    'react-native': { NativeModules: {} },
  };
  loaded.require = (name) => name in mocks ? mocks[name] : module.require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return { api: loaded.exports, servers };
}

(async () => {
  const file = {
    contentId: 'lesson', localUri: 'file:///downloads/lesson%20%23%3F.mp4', title: 'Lesson',
    sourceUrl: 'https://cdn.example.com/lesson.mp4?expires=9999999999',
  };
  const { api, servers } = makeCastHarness();
  const urls = await Promise.all([
    api.resolveOfflineCastMediaUrl(file), api.resolveOfflineCastMediaUrl({ ...file }),
  ]);
  assert.deepEqual(urls, ['http://192.168.1.12:4567/lesson%20%23%3F.mp4', 'http://192.168.1.12:4567/lesson%20%23%3F.mp4']);
  assert.equal(servers.length, 1, 'Concurrent preparations must share a server');
  assert.equal(servers[0].options.fileDir, '/downloads');
  assert.equal(servers[0].options.nonLocal, true);
  assert.equal(servers[0].options.stopInBackground, false);
  assert.ok(servers[0].options.extraConfig.includes('video/mp4'));
  await api.resolveOfflineCastMediaUrl({ ...file, localUri: '/downloads/other.mp4' });
  assert.equal(servers[0].stops, 1, 'Changing the selected file must stop the old server');
  assert.equal(servers.length, 2);
  await api.stopOfflineCastServer();
  assert.equal(servers[1].stops, 1);

  const missing = makeCastHarness({ exists: false });
  assert.equal(await missing.api.resolveOfflineCastMediaUrl(file), null);
  assert.equal(missing.servers.length, 0, 'Missing downloads must never use the internet source');
  const loopback = makeCastHarness({ origin: 'http://127.0.0.1:4567' });
  assert.equal(await loopback.api.resolveOfflineCastMediaUrl(file), null);
  assert.equal(loopback.servers[0].stops, 1, 'Reject addresses the TV cannot reach');

  let release;
  const delayed = makeCastHarness({ startGate: new Promise((resolve) => { release = resolve; }) });
  const preparation = delayed.api.resolveOfflineCastMediaUrl(file);
  const stopping = delayed.api.stopOfflineCastServer();
  release();
  await Promise.all([preparation, stopping]);
  assert.equal(delayed.servers[0].stops, 1, 'Closing during startup must not leak the server');
  const mediaFilename = path.resolve(__dirname, '../src/lib/ott-cast-media.ts');
  const media = new Module(mediaFilename, module);
  media.filename = mediaFilename;
  media.paths = module.paths;
  media.require = (name) => ({
    'react-native': { NativeModules: { RNGCCastContext: {} } },
    '@/src/lib/ott-stream-playback': { shouldAttachPlaybackAuthHeaders: () => true },
  })[name] || module.require(name);
  media._compile(ts.transpileModule(fs.readFileSync(mediaFilename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, mediaFilename);
  const canCast = media.exports.isCastableStreamUrl;
  assert.equal(canCast(urls[0], { deviceHosted: true }), true, 'The download URL must pass the player and Cast loader checks');
  assert.equal(canCast('http://192.168.1.12:4567/api/student/download', { deviceHosted: true }), false);
  assert.equal(canCast('file:///downloads/lesson.mp4', { deviceHosted: true }), false);
  assert.equal(canCast('http://127.0.0.1:4567/lesson.mp4', { deviceHosted: true }), false);
  assert.equal(canCast('https://api.example.com/api/student/download'), false);
  console.log('Offline Cast local serving, URL encoding, reuse, shutdown and loopback checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
