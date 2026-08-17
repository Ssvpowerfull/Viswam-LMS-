const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  AndroidConfig,
} = require('@expo/config-plugins');

const TV_FEATURES = [
  { name: 'android.software.leanback', required: 'false' },
  { name: 'android.hardware.touchscreen', required: 'false' },
  { name: 'android.hardware.faketouch', required: 'false' },
  { name: 'android.hardware.microphone', required: 'false' },
  { name: 'android.hardware.camera', required: 'false' },
  { name: 'android.hardware.screen.portrait', required: 'false' },
];

/** Android TV banner is 320×180 dp — density folders below hold the matching PNGs. */
const TV_BANNER_DENSITIES = [
  'drawable-mdpi',
  'drawable-hdpi',
  'drawable-xhdpi',
  'drawable-xxhdpi',
  'drawable-xxxhdpi',
];

function ensureUsesFeature(androidManifest, name, required) {
  // cfg.modResults shape is `{ manifest: { ... } }` — features belong under that node.
  const root = androidManifest?.manifest ?? androidManifest;
  if (!root['uses-feature']) root['uses-feature'] = [];
  const existing = root['uses-feature'].find((f) => f.$?.['android:name'] === name);
  if (existing) {
    existing.$['android:required'] = required;
    return;
  }
  root['uses-feature'].push({
    $: { 'android:name': name, 'android:required': required },
  });
}

/**
 * Copy dedicated 16:9 TV launcher banners into android/app/src/main/res.
 * Source of truth lives under mobile/assets/tv/ (survives `expo prebuild`):
 *   assets/tv/drawable-xhdpi/tv_banner.png, etc.
 * Regenerate with: python mobile/scripts/generate-tv-banner.py
 */
function withAndroidTvBannerAssets(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const assetTvRoot = path.join(projectRoot, 'assets', 'tv');
      const resRoot = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      const masterBanner = path.join(assetTvRoot, 'tv_banner.png');

      let copied = 0;
      for (const density of TV_BANNER_DENSITIES) {
        const source = path.join(assetTvRoot, density, 'tv_banner.png');
        const fallback = masterBanner;
        const from = fs.existsSync(source) ? source : fallback;
        if (!fs.existsSync(from)) continue;

        const destDir = path.join(resRoot, density);
        fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(from, path.join(destDir, 'tv_banner.png'));
        copied += 1;
      }

      const xhdpiBanner = path.join(resRoot, 'drawable-xhdpi', 'tv_banner.png');
      if (!fs.existsSync(xhdpiBanner)) {
        throw new Error(
          'Android TV banner missing after copy. Expected assets/tv/drawable-xhdpi/tv_banner.png ' +
            `(copied=${copied}). Run: python mobile/scripts/generate-tv-banner.py`,
        );
      }

      return cfg;
    },
  ]);
}

/**
 * Expo config plugin — Android TV Leanback launcher, optional hardware, and TV banner.
 * @type {import('@expo/config-plugins').ConfigPlugin}
 */
function withAndroidTvRemoteKeys(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') return cfg;

    let source = cfg.modResults.contents;
    const importAnchor = 'import android.os.Bundle';
    const remoteImports = [
      'import android.app.UiModeManager',
      'import android.content.Context',
      'import android.content.pm.ActivityInfo',
      'import android.content.res.Configuration',
      'import android.view.KeyEvent',
      'import com.facebook.react.bridge.Arguments',
      'import com.facebook.react.modules.core.DeviceEventManagerModule',
    ];
    for (const statement of remoteImports) {
      if (!source.includes(statement)) {
        source = source.replace(importAnchor, `${importAnchor}\n${statement}`);
      }
    }

    if (!source.includes('AndroidTvRemoteKey')) {
      const methodAnchor = '  override fun getMainComponentName()';
      const method = `  // @generated begin android-tv-remote-keys
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.action == KeyEvent.ACTION_DOWN) {
      val eventType = when (event.keyCode) {
        KeyEvent.KEYCODE_DPAD_UP -> "up"
        KeyEvent.KEYCODE_DPAD_DOWN -> "down"
        KeyEvent.KEYCODE_DPAD_LEFT -> "left"
        KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
        KeyEvent.KEYCODE_DPAD_CENTER,
        KeyEvent.KEYCODE_ENTER,
        KeyEvent.KEYCODE_NUMPAD_ENTER -> "select"
        KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
        KeyEvent.KEYCODE_HEADSETHOOK -> "playPause"
        KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
        KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
        KeyEvent.KEYCODE_MEDIA_REWIND -> "rewind"
        KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "fastForward"
        else -> null
      }
      if (eventType != null) {
        val payload = Arguments.createMap().apply {
          putString("eventType", eventType)
          putInt("keyCode", event.keyCode)
          putInt("repeatCount", event.repeatCount)
        }
        reactNativeHost.reactInstanceManager.currentReactContext
          ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          ?.emit("AndroidTvRemoteKey", payload)
      }
    }
    return super.dispatchKeyEvent(event)
  }
  // @generated end android-tv-remote-keys

`;
      if (source.includes(methodAnchor)) {
        source = source.replace(methodAnchor, `${method}${methodAnchor}`);
      }
    }

    const orientationSetup = `    // @generated begin AndroidTvLandscape
    val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
    if (uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) {
      requestedOrientation =
        if (Build.VERSION.SDK_INT >= 33)
          ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
        else
          ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
    }
    // @generated end AndroidTvLandscape`;
    const blockRe =
      /\/\/ @generated begin AndroidTvLandscape[\s\S]*?\/\/ @generated end AndroidTvLandscape/;
    if (blockRe.test(source)) {
      source = source.replace(blockRe, orientationSetup.trim());
    } else {
      const onCreateAnchor = '  override fun onCreate(savedInstanceState: Bundle?) {';
      if (source.includes(onCreateAnchor)) {
        source = source.replace(onCreateAnchor, `${onCreateAnchor}\n${orientationSetup}`);
      }
    }

    cfg.modResults.contents = source;
    return cfg;
  });
}

function withAndroidTv(config) {
  config = withAndroidTvBannerAssets(config);

  const withManifest = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    for (const feature of TV_FEATURES) {
      ensureUsesFeature(manifest, feature.name, feature.required);
    }

    // Always set a dedicated TV banner (never reuse the square launcher icon).
    // Google requires android:banner on <application>; also set it on the
    // LEANBACK_LAUNCHER activity so the TV home row uses the 16:9 banner.
    app.$['android:icon'] = app.$['android:icon'] || '@mipmap/ic_launcher';
    app.$['android:banner'] = '@drawable/tv_banner';

    // Must pass the full manifest object (not the <application> node).
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    mainActivity.$['android:banner'] = '@drawable/tv_banner';
    if (!mainActivity['intent-filter']) mainActivity['intent-filter'] = [];

    const launcherFilter = mainActivity['intent-filter'].find((filter) =>
      filter.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN') &&
      filter.category?.some((c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER'),
    );

    if (launcherFilter) {
      const hasLeanback = launcherFilter.category?.some(
        (c) => c.$?.['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER',
      );
      if (!hasLeanback) {
        launcherFilter.category = launcherFilter.category || [];
        launcherFilter.category.push({
          $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' },
        });
      }
    } else {
      mainActivity['intent-filter'].unshift({
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.LAUNCHER' } },
          { $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } },
        ],
      });
    }

    const leanbackOnlyFilters = mainActivity['intent-filter'].filter(
      (filter) =>
        filter.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN') &&
        filter.category?.some(
          (c) => c.$?.['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER',
        ) &&
        !filter.category?.some(
          (c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER',
        ),
    );
    mainActivity['intent-filter'] = mainActivity['intent-filter'].filter(
      (f) => !leanbackOnlyFilters.includes(f),
    );

    if (process.env.EXPO_ANDROID_TV === '1') {
      // Non-sensor lock. Android 13+ TV runtime overrides to reverseLandscape.
      mainActivity.$['android:screenOrientation'] = 'landscape';
    }

    return cfg;
  });
  return withAndroidTvRemoteKeys(withManifest);
}

module.exports = withAndroidTv;
