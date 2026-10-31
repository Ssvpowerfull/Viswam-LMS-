const fs = require('fs');
const path = require('path');
const { withTvFocusTracking } = require('./withTvFocusTracking');
const {
  withAndroidManifest,
  withAppBuildGradle,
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

/** Play TV quality targets 1080p as xhdpi and requires this exact pixel size. */
const TV_BANNER_FOLDER = 'drawable-xhdpi';
const TV_BANNER_FILE = 'tv_banner.png';
const EXTRA_BANNER_FOLDERS = [
  'drawable-mdpi',
  'drawable-hdpi',
  'drawable-xxhdpi',
  'drawable-xxxhdpi',
  'drawable',
  'drawable-nodpi',
  'drawable-anydpi',
];

const LAUNCHER_FOLDERS = [
  'mipmap-mdpi',
  'mipmap-hdpi',
  'mipmap-xhdpi',
  'mipmap-xxhdpi',
  'mipmap-xxxhdpi',
];

const ADAPTIVE_ICON_LEFTOVERS = [
  'ic_launcher.xml',
  'ic_launcher_round.xml',
  'ic_launcher.webp',
  'ic_launcher_round.webp',
  'ic_launcher_foreground.webp',
  'ic_launcher_monochrome.webp',
  'ic_launcher_foreground.png',
  'ic_launcher_monochrome.png',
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

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function removePath(target) {
  if (!fs.existsSync(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
}

/**
 * Install the Play-TV-safe launcher assets and strip adaptive-icon XML.
 * Source of truth: mobile/assets/tv/ (survives `expo prebuild`).
 * Regenerate with: python mobile/scripts/generate-tv-banner.py
 */
function withAndroidTvBannerAssets(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const assetTvRoot = path.join(projectRoot, 'assets', 'tv');
      const resRoot = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      const xhdpiSource = path.join(assetTvRoot, TV_BANNER_FOLDER, TV_BANNER_FILE);
      if (!fs.existsSync(xhdpiSource)) {
        throw new Error(
          'Android TV banner missing. Expected assets/tv/drawable-xhdpi/tv_banner.png. ' +
            'Run: python mobile/scripts/generate-tv-banner.py',
        );
      }

      copyFile(xhdpiSource, path.join(resRoot, TV_BANNER_FOLDER, TV_BANNER_FILE));

      for (const folder of EXTRA_BANNER_FOLDERS) {
        removePath(path.join(resRoot, folder, TV_BANNER_FILE));
      }

      for (const folder of LAUNCHER_FOLDERS) {
        const destDir = path.join(resRoot, folder);
        fs.mkdirSync(destDir, { recursive: true });
        for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) {
          const source = path.join(assetTvRoot, folder, name);
          if (!fs.existsSync(source)) {
            throw new Error(
              `Android TV launcher icon missing: assets/tv/${folder}/${name}. ` +
                'Run: python mobile/scripts/generate-tv-banner.py',
            );
          }
          copyFile(source, path.join(destDir, name));
        }
        for (const leftover of ADAPTIVE_ICON_LEFTOVERS) {
          removePath(path.join(destDir, leftover));
        }
      }

      removePath(path.join(resRoot, 'mipmap-anydpi-v26'));
      removePath(path.join(resRoot, 'mipmap-anydpi'));

      return cfg;
    },
  ]);
}

function withAndroidTvDensitySplits(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') return cfg;
    let contents = cfg.modResults.contents;
    if (!contents.includes('android-tv-bundle-density')) {
      const block = `    // @generated begin android-tv-bundle-density
    bundle {
        density {
            enableSplit false
        }
    }
    // @generated end android-tv-bundle-density
`;
      if (!contents.includes('android {')) {
        throw new Error('Could not patch app/build.gradle: missing android { block }');
      }
      contents = contents.replace('android {', `android {\n${block}`);
    }
    if (!contents.includes('assertAndroidTvLauncherAssets')) {
      contents += `
def readPngSize(File file) {
    def raf = new RandomAccessFile(file, "r")
    try {
        raf.skipBytes(16)
        return [raf.readInt(), raf.readInt()]
    } finally {
        raf.close()
    }
}

tasks.register("assertAndroidTvLauncherAssets") {
    doLast {
        def resDir = file("src/main/res")
        def banner = file("src/main/res/drawable-xhdpi/tv_banner.png")
        if (!banner.exists()) {
            throw new GradleException("Android TV banner missing: drawable-xhdpi/tv_banner.png (need 320x180 RGB PNG)")
        }
        def bannerSize = readPngSize(banner)
        if (bannerSize != [320, 180]) {
            throw new GradleException("Android TV banner must be 320x180 px, found \${bannerSize[0]}x\${bannerSize[1]}")
        }
        def extraBanners = fileTree(resDir).matching {
            include "drawable*/tv_banner.png"
            exclude "drawable-xhdpi/tv_banner.png"
        }
        if (!extraBanners.isEmpty()) {
            throw new GradleException("Extra TV banners must not be packaged (Play xhdpi checker): \${extraBanners.files}")
        }
        def icon = file("src/main/res/mipmap-xhdpi/ic_launcher.png")
        if (!icon.exists()) {
            throw new GradleException("Android TV icon missing: mipmap-xhdpi/ic_launcher.png (need 512x512 RGB PNG)")
        }
        def iconSize = readPngSize(icon)
        if (iconSize != [512, 512]) {
            throw new GradleException("Android TV icon must be 512x512 px, found \${iconSize[0]}x\${iconSize[1]}")
        }
        def anydpi = file("src/main/res/mipmap-anydpi-v26")
        if (anydpi.exists()) {
            throw new GradleException("Remove mipmap-anydpi-v26 adaptive icons before shipping Android TV")
        }
        def webpLaunchers = fileTree(resDir).matching { include "mipmap*/ic_launcher*.webp" }
        if (!webpLaunchers.isEmpty()) {
            throw new GradleException("Launcher WebP leftovers must be removed: \${webpLaunchers.files}")
        }
    }
}
tasks.matching { it.name == "preBuild" }.configureEach {
    dependsOn("assertAndroidTvLauncherAssets")
}
`;
    }
    cfg.modResults.contents = contents;
    return cfg;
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
        reactHost?.currentReactContext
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
    applyClassroomPanelOrientation()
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

    if (!source.includes('fun applyClassroomPanelOrientation')) {
      const methodAnchor = '  override fun getMainComponentName()';
      const panelOrientation = `  // @generated begin AndroidTvPanelOrientation
  override fun onResume() {
    super.onResume()
    applyClassroomPanelOrientation()
  }

  /**
   * These wall panels are already upright. Their natural "landscape" is
   * physically upside down; the manufacturer only corrects that when an app
   * does not request a direction. Sensor, user, and fixed landscape all pick
   * the inverted one, so the window (and the keyboard) draw 180° off.
   * Leave orientation unspecified — the same rotation as the Android home screen.
   */
  private fun applyClassroomPanelOrientation() {
    val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
    val television = uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
    val cfg = resources.configuration
    val shortDp = minOf(cfg.screenWidthDp, cfg.screenHeightDp)
    val longDp = maxOf(cfg.screenWidthDp, cfg.screenHeightDp)
    val aspect = if (shortDp > 0) longDp.toFloat() / shortDp else 0f
    val classroomPanel = shortDp >= 600 && aspect >= 1.7f
    if (!television && !classroomPanel) return
    if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED) {
      requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
  }
  // @generated end AndroidTvPanelOrientation

`;
      if (source.includes(methodAnchor)) {
        source = source.replace(methodAnchor, `${panelOrientation}${methodAnchor}`);
      }
    }

    cfg.modResults.contents = withTvFocusTracking(source);
    return cfg;
  });
}

function withAndroidTv(config) {
  config = withAndroidTvBannerAssets(config);
  config = withAndroidTvDensitySplits(config);

  const withManifest = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);

    for (const feature of TV_FEATURES) {
      ensureUsesFeature(manifest, feature.name, feature.required);
    }

    // Always set a dedicated TV banner (never reuse the square launcher icon).
    // Google requires android:banner on <application>; also set it on the
    // LEANBACK_LAUNCHER activity so the TV home row uses the 16:9 banner.
    app.$['android:icon'] = '@mipmap/ic_launcher';
    app.$['android:roundIcon'] = '@mipmap/ic_launcher_round';
    app.$['android:banner'] = '@drawable/tv_banner';
    app.$['tools:replace'] = 'android:banner,android:icon,android:roundIcon';

    // Must pass the full manifest object (not the <application> node).
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    mainActivity.$['android:icon'] = '@mipmap/ic_launcher';
    mainActivity.$['android:banner'] = '@drawable/tv_banner';
    mainActivity.$['android:label'] = mainActivity.$['android:label'] || '@string/app_name';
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
      // Do not lock landscape. These wall boards draw any requested landscape
      // direction upside down; unspecified matches the Android home screen.
      mainActivity.$['android:screenOrientation'] = 'unspecified';
    }

    return cfg;
  });
  return withAndroidTvRemoteKeys(withManifest);
}

module.exports = withAndroidTv;
