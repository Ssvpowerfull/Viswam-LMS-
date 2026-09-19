const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// Exercise prebuild transforms without regenerating the existing Android project.
const pluginPath = path.resolve(__dirname, '../plugins/withCastAndroidPermissions.js');
const pluginModule = new Module(pluginPath, module);
pluginModule.filename = pluginPath;
pluginModule.paths = module.paths;
pluginModule.require = (name) => name === '@expo/config-plugins'
  ? {
      withMainActivity: (config, transform) => { config.activityTransform = transform; return config; },
      withAndroidManifest: (config, transform) => { config.manifestTransform = transform; return config; },
    }
  : module.require(name);
pluginModule._compile(fs.readFileSync(pluginPath, 'utf8'), pluginPath);
const transforms = pluginModule.exports({});
const initialize = 'com.reactnative.googlecast.api.RNGCCastContext.getSharedInstance(this)';
for (const [language, source] of [
  ['kt', 'override fun onCreate(savedInstanceState: Bundle?) {\n    super.onCreate(null)\n  }'],
  ['java', 'public void onCreate(Bundle state) {\n    super.onCreate(state);\n  }'],
]) {
  const config = { modResults: { language, contents: source } };
  transforms.activityTransform(config);
  assert.ok(config.modResults.contents.includes(initialize + (language === 'java' ? ';' : '')));
  assert.ok(config.modResults.contents.indexOf(initialize) > config.modResults.contents.indexOf('super.onCreate'));
  const once = config.modResults.contents;
  transforms.activityTransform(config);
  assert.equal(config.modResults.contents, once, 'Cast initialization must be idempotent');
}
const manifest = { modResults: { manifest: {} } };
transforms.manifestTransform(manifest);
transforms.manifestTransform(manifest);
const permissions = manifest.modResults.manifest['uses-permission'];
assert.equal(permissions.filter((p) => p.$['android:name'] === 'android.permission.NEARBY_WIFI_DEVICES').length, 1);
assert.equal(permissions.find((p) => p.$['android:name'] === 'android.permission.ACCESS_FINE_LOCATION').$['android:maxSdkVersion'], '32');
console.log('Cast prebuild initialization and permission checks passed');

const ts = require('typescript');
function loadTs(relative, mocks) {
  const filename = path.resolve(__dirname, '..', relative);
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (name) => name in mocks ? mocks[name] : module.require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return loaded.exports;
}

(async () => {
  let requests = 0;
  let grant;
  const permissions = loadTs('src/lib/ott-cast-permissions.ts', {
    'react-native': {
      Linking: {}, Platform: { OS: 'android', Version: 33 },
      PermissionsAndroid: {
        RESULTS: { GRANTED: 'granted' }, check: async () => false,
        request: () => { requests++; return new Promise((resolve) => { grant = resolve; }); },
      },
    },
  });
  const first = permissions.ensureOttCastPermissions();
  const second = permissions.ensureOttCastPermissions();
  await Promise.resolve();
  assert.equal(requests, 1, 'Concurrent controls must share the permission prompt');
  grant('granted');
  assert.deepEqual(await Promise.all([first, second]), [true, true]);

  let scans = 0;
  let running = false;
  const discovery = loadTs('src/lib/ott-cast-discovery.ts', {
    'react-native': { Platform: { OS: 'android' } },
    '@/src/lib/ott-cast-media': { isGoogleCastNativeAvailable: () => true },
    '@/src/lib/ott-cast-permissions': { ensureOttCastPermissions: async () => true },
    'react-native-google-cast': {
      PlayServicesState: { SUCCESS: 'success' },
      default: {
        getPlayServicesState: async () => 'success', getCastState: async () => 'noDevicesAvailable',
        getDiscoveryManager: () => ({
          isRunning: async () => running,
          startDiscovery: async () => { scans++; running = true; },
        }),
      },
    },
  });
  await discovery.ensureOttCastDiscovery();
  await discovery.ensureOttCastDiscovery();
  assert.equal(scans, 1);
  running = false; // Native callback released when the app backgrounds.
  await discovery.ensureOttCastDiscovery();
  assert.equal(scans, 2, 'Discovery must restart after native discovery stops');
  await discovery.ensureOttCastDiscovery(true);
  assert.equal(scans, 3, 'Picker refresh must request discovery even when already running');
  console.log('Cast permission concurrency, resume and forced discovery checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
