const { withAndroidManifest, AndroidConfig } = require('@expo/config-plugins');

const TV_FEATURES = [
  { name: 'android.software.leanback', required: 'false' },
  { name: 'android.hardware.touchscreen', required: 'false' },
  { name: 'android.hardware.faketouch', required: 'false' },
  { name: 'android.hardware.microphone', required: 'false' },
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
function withAndroidTv(config) {
  return withAndroidManifest(config, (cfg) => {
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
}

module.exports = withAndroidTv;
