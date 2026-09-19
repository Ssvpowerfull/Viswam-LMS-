const { withAndroidManifest, withMainActivity } = require('@expo/config-plugins');

/**
 * Cast discovery permissions that survive Expo prebuild:
 * - NEARBY_WIFI_DEVICES (API 33+) with neverForLocation
 * - ACCESS_FINE_LOCATION only through API 32 (Wi‑Fi scan for Cast)
 */
function withCastAndroidPermissions(config) {
  config = withMainActivity(config, (config) => {
    const contents = config.modResults.contents;
    const initialize = 'com.reactnative.googlecast.api.RNGCCastContext.getSharedInstance(this)';
    if (!contents.includes(initialize)) {
      const java = config.modResults.language === 'java';
      const pattern = /super\.onCreate\([^;\n]*\);?/;
      if (!pattern.test(contents)) throw new Error('Cannot locate MainActivity.onCreate for Cast initialization');
      config.modResults.contents = contents.replace(pattern, (match) =>
        `${match}\n    ${initialize}${java ? ';' : ''}`);
    }
    return config;
  });
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults;
    const permissions = manifest.manifest['uses-permission'] || [];

    const ensure = (name, attrs = {}) => {
      const existing = permissions.find((p) => p.$?.['android:name'] === name);
      if (existing) {
        existing.$ = { ...existing.$, 'android:name': name, ...attrs };
        return;
      }
      permissions.push({ $: { 'android:name': name, ...attrs } });
    };

    ensure('android.permission.NEARBY_WIFI_DEVICES', {
      'android:usesPermissionFlags': 'neverForLocation',
    });
    ensure('android.permission.ACCESS_FINE_LOCATION', {
      'android:maxSdkVersion': '32',
    });
    ensure('android.permission.ACCESS_WIFI_STATE');
    ensure('android.permission.CHANGE_WIFI_MULTICAST_STATE');
    ensure('android.permission.ACCESS_NETWORK_STATE');

    manifest.manifest['uses-permission'] = permissions;
    return config;
  });
}

module.exports = withCastAndroidPermissions;
