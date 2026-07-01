const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

/**
 * Expo config plugin — Android TV Leanback launcher + banner.
 * @type {import('@expo/config-plugins').ConfigPlugin}
 */
function withAndroidTv(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(app);
    if (!mainActivity['intent-filter']) mainActivity['intent-filter'] = [];

    const hasLeanback = mainActivity['intent-filter'].some((filter) =>
      filter.category?.some((c) => c.$?.['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER'),
    );

    if (!hasLeanback) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } },
        ],
      });
    }

    if (!manifest['uses-feature']) manifest['uses-feature'] = [];
    const hasTouchscreen = manifest['uses-feature'].some(
      (f) => f.$?.['android:name'] === 'android.hardware.touchscreen',
    );
    if (!hasTouchscreen) {
      manifest['uses-feature'].push({
        $: { 'android:name': 'android.hardware.touchscreen', 'android:required': 'false' },
      });
    }

    // Optional TV-only APK profile: set EXPO_ANDROID_TV=1 in EAS env to lock landscape in manifest.
    if (process.env.EXPO_ANDROID_TV === '1') {
      mainActivity.$['android:screenOrientation'] = 'sensorLandscape';
    }

    return cfg;
  });
}

module.exports = withAndroidTv;
