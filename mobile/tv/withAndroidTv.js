const { withAndroidManifest, withMainActivity, AndroidConfig } = require('@expo/config-plugins');

const TV_FEATURES = [
  { name: 'android.software.leanback', required: 'false' },
  { name: 'android.hardware.touchscreen', required: 'false' },
  { name: 'android.hardware.faketouch', required: 'false' },
  { name: 'android.hardware.microphone', required: 'false' },
  { name: 'android.hardware.camera', required: 'false' },
  { name: 'android.hardware.screen.portrait', required: 'false' },
];

function ensureUsesFeature(manifest, name, required) {
  if (!manifest['uses-feature']) manifest['uses-feature'] = [];
  const existing = manifest['uses-feature'].find((f) => f.$?.['android:name'] === name);
  if (existing) {
    existing.$['android:required'] = required;
    return;
  }
  manifest['uses-feature'].push({
    $: { 'android:name': name, 'android:required': required },
  });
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

    if (!source.includes('AndroidTvLandscape')) {
      const onCreateAnchor = '  override fun onCreate(savedInstanceState: Bundle?) {';
      const orientationSetup = `
    // @generated begin AndroidTvLandscape
    val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
    if (uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) {
      requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    }
    // @generated end AndroidTvLandscape`;
      if (source.includes(onCreateAnchor)) {
        source = source.replace(onCreateAnchor, `${onCreateAnchor}${orientationSetup}`);
      }
    }

    cfg.modResults.contents = source;
    return cfg;
  });
}

function withAndroidTv(config) {
  const withManifest = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    for (const feature of TV_FEATURES) {
      ensureUsesFeature(manifest, feature.name, feature.required);
    }

    if (!app.$['android:banner']) {
      app.$['android:banner'] = '@drawable/tv_banner';
    }

    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(app);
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
      mainActivity.$['android:screenOrientation'] = 'sensorLandscape';
    }

    return cfg;
  });
  return withAndroidTvRemoteKeys(withManifest);
}

module.exports = withAndroidTv;
