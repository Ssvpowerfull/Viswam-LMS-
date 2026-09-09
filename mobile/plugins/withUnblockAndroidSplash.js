const {
  withMainActivity,
  withAndroidManifest,
  AndroidConfig,
  withAndroidStyles,
} = require('@expo/config-plugins');

/**
 * Standalone APK crash/exit on Xiaomi: Android 12 Theme.SplashScreen + large
 * PNG icon crashes before React mounts. Expo Go never uses this theme.
 */
function withUnblockAndroidSplash(config) {
  config = withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') return cfg;
    let source = cfg.modResults.contents;

    source = source.replace(
      /\n\s*SplashScreenManager\.registerOnActivity\(this\)\n/,
      '\n',
    );
    source = source.replace(
      /\n\s*try \{\s*SplashScreenManager\.registerOnActivity\(this\)[\s\S]*?catch \(t: Throwable\) \{[\s\S]*?\}\n/,
      '\n',
    );
    source = source.replace(
      /\n\s*RNGCCastContext\.getSharedInstance\(this\)\n/,
      '\n',
    );
    source = source.replace(
      /\n\s*try \{\s*RNGCCastContext\.getSharedInstance\(this\)[\s\S]*?catch \(t: Throwable\) \{[\s\S]*?\}\n/,
      '\n',
    );

    if (!source.includes('setTheme(R.style.AppTheme)')) {
      source = source.replace(
        'super.onCreate(null)',
        'setTheme(R.style.AppTheme)\n    super.onCreate(null)',
      );
    }

    cfg.modResults.contents = source;
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity.$['android:theme'] = '@style/AppTheme';
    return cfg;
  });

  config = withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults;
    const resources = styles.resources || styles;
    const styleList = resources.style || [];
    const splash = styleList.find(
      (s) => s.$?.name === 'Theme.App.SplashScreen' || s.$?.name === 'AppTheme',
    );
    for (const style of styleList) {
      if (style.$?.name !== 'Theme.App.SplashScreen') continue;
      style.$.parent = 'AppTheme';
      style.item = (style.item || []).filter((item) => {
        const name = item.$?.name || '';
        return !name.includes('SplashScreen') && !name.includes('splash');
      });
    }
    cfg.modResults = styles;
    return cfg;
  });

  return config;
}

module.exports = withUnblockAndroidSplash;
