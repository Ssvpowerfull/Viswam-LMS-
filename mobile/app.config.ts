import type { ConfigContext, ExpoConfig } from 'expo/config';

/** HTTP LMS API host — keep in sync with `src/lib/api.ts` → PRODUCTION_URLS */
const INSECURE_HTTP_HOSTS = ['68.183.90.4', '206.189.179.75', '192.168.200.220', 'localhost'] as const;

const PRODUCTION_URLS = {
  API: 'http://68.183.90.4:5000',
  WEB_APP: 'https://viswam-lms-frontend.vercel.app',
  ABACUS_API: 'https://viswam-abacus-backend-production.up.railway.app',
} as const;

function atsExceptionDomains(): Record<string, { NSExceptionAllowsInsecureHTTPLoads: boolean }> {
  const domains: Record<string, { NSExceptionAllowsInsecureHTTPLoads: boolean }> = {};
  for (const host of INSECURE_HTTP_HOSTS) {
    domains[host] = { NSExceptionAllowsInsecureHTTPLoads: true };
  }
  return domains;
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'SkillHour by Viswam Edutech',
  slug: 'viswam-lms',
  version: '1.0.0',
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
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: atsExceptionDomains(),
      },
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/android-icon-foreground.png',
    },
    predictiveBackGestureEnabled: false,
    package: 'com.akhilesh26.viswamlms',
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/icon.png',
  },
  plugins: [
    './tv/withAndroidTv.js',
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/skillhour.jpeg',
        resizeMode: 'contain',
        backgroundColor: '#E8F4FC',
      },
    ],
    'expo-secure-store',
    [
      'expo-screen-orientation',
      {
        initialOrientation: 'ALL',
      },
    ],
    [
      'react-native-google-cast',
      {
        iosStartDiscoveryAfterFirstTapOnCastButton: true,
      },
    ],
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
          usesCleartextTraffic: true,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    router: {},
    eas: {
<<<<<<< Updated upstream
      projectId: '29b4583c-ef73-4458-bbe5-870a563a179c',
=======
      projectId: 'def6de86-c9d4-451f-81d0-31091aecfee7',
>>>>>>> Stashed changes
    },
    productionUrls: PRODUCTION_URLS,
  },
});
