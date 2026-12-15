import type { ConfigContext } from 'expo/config';

/**
 * HUI-021: plain-HTTP exceptions are for local development only (Expo Go / `development` EAS profile).
 * Every other EAS profile (production, apk, android-tv, preview, instrumentation) ships HTTPS-only.
 */
const ALLOW_DEV_CLEARTEXT =
  !process.env.EAS_BUILD_PROFILE || process.env.EAS_BUILD_PROFILE === 'development';

/** Local/LAN API hosts allowed over HTTP in development builds only. */
const INSECURE_HTTP_HOSTS = [
  '192.168.200.220',
  '10.142.27.195',
  'localhost',
  '127.0.0.1',
  '192.168.1.14',
] as const;

const PRODUCTION_URLS = {
  API: 'https://skillhour-api-production.up.railway.app', // keep in sync with src/lib/api.ts; real domain pending (B1)
  WEB_APP: 'https://viswam-lms-frontend.vercel.app',
} as const;

function atsExceptionDomains(): Record<string, { NSExceptionAllowsInsecureHTTPLoads: boolean }> {
  const domains: Record<string, { NSExceptionAllowsInsecureHTTPLoads: boolean }> = {};
  for (const host of INSECURE_HTTP_HOSTS) {
    domains[host] = { NSExceptionAllowsInsecureHTTPLoads: true };
  }
  return domains;
}

export default ({ config }: ConfigContext) => ({
  ...config,
  name: 'SkillHour by Viswam Edutech',
  slug: 'viswam-lms',
  owner: 'amenityforge_2026',
  version: '1.1.13',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'viswamlms',
  userInterfaceStyle: 'dark',
  ios: {
    supportsTablet: true,
    requireFullScreen: true,
    bundleIdentifier: 'com.akhilesh26.viswamlms',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocalNetworkUsageDescription:
        'SkillHour uses your local network to find Chromecast and Cast-enabled TVs on the same Wi‑Fi.',
      NSCameraUsageDescription:
        'SkillHour needs camera access so students can take a profile photo.',
      NSPhotoLibraryUsageDescription:
        'SkillHour needs photo library access so students can choose a profile photo.',
      NSBonjourServices: ['_googlecast._tcp', '_CC1AD845._googlecast._tcp'],
      UISupportedInterfaceOrientations: [
        'UIInterfaceOrientationPortrait',
        'UIInterfaceOrientationLandscapeLeft',
        'UIInterfaceOrientationLandscapeRight',
      ],
      'UISupportedInterfaceOrientations~ipad': [
        'UIInterfaceOrientationPortrait',
        'UIInterfaceOrientationPortraitUpsideDown',
        'UIInterfaceOrientationLandscapeLeft',
        'UIInterfaceOrientationLandscapeRight',
      ],
      NSAppTransportSecurity: ALLOW_DEV_CLEARTEXT
        ? { NSAllowsLocalNetworking: true, NSExceptionDomains: atsExceptionDomains() }
        : {},
      UIBackgroundModes: ['fetch', 'processing', 'remote-notification'],
    },
  },
  android: {
    icon: './assets/images/play-console-icon-512.png',
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/android-icon-foreground.png',
    },
    predictiveBackGestureEnabled: false,
    package: 'com.akhilesh26.viswamlms',
    blockedPermissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    permissions: [
      'CAMERA',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.NEARBY_WIFI_DEVICES',
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.CHANGE_WIFI_MULTICAST_STATE',
      'android.permission.ACCESS_NETWORK_STATE',
    ],
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/icon.png',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-image',
    'expo-sharing',
    'expo-status-bar',
    'expo-web-browser',
    [
      'expo-image-picker',
      {
        cameraPermission:
          'SkillHour needs camera access so students can take a profile photo.',
        photosPermission:
          'SkillHour needs photo library access so students can choose a profile photo.',
        microphonePermission: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'SkillHour needs camera access so teachers can scan OMR answer sheets.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/skillhour.png',
        resizeMode: 'contain',
        backgroundColor: '#E8F4FC',
      },
    ],
    'expo-secure-store',
    [
      'expo-audio',
      {
        microphonePermission: false,
        recordAudioAndroid: false,
        enableBackgroundPlayback: false,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/icon.png',
        color: '#0B1F3A',
        defaultChannel: 'videos',
      },
    ],
    [
      'expo-screen-orientation',
      {
        initialOrientation: 'ALL',
      },
    ],
    [
      'react-native-google-cast',
      {
        receiverAppId: 'CC1AD845',
        iosStartDiscoveryAfterFirstTapOnCastButton: false,
        expandedController: true,
      },
    ],
    './plugins/withCastAndroidPermissions.js',
    [
      'expo-video',
      {
        supportsBackgroundPlayback: false,
        supportsPictureInPicture: true,
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: ALLOW_DEV_CLEARTEXT,
          useLegacyPackaging: true,
        },
      },
    ],
    './plugins/withHermesCompilerPath.js',
    './plugins/withUnblockAndroidSplash.js',
    // Last so it can strip Expo's adaptive-icon XML after icon generation.
    './tv/withAndroidTv.js',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    router: {},
    eas: {
      projectId: 'a7076fdd-3725-4bea-a5ca-9a3d718f4c06',
    },
    productionUrls: PRODUCTION_URLS,
  },
});
