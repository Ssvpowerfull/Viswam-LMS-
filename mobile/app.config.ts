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
  icon: './assets/skillhour.jpeg',
  scheme: 'viswamlms',
  userInterfaceStyle: 'dark',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.akhilesh26.viswamlms',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: {
        NSAllowsLocalNetworking: true,
        NSExceptionDomains: atsExceptionDomains(),
      },
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    package: 'com.akhilesh26.viswamlms',
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/skillhour.jpeg',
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
    'expo-screen-orientation',
    'expo-video',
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
      projectId: '09c61b1b-e74d-4de9-bb07-08048dd471cb',
    },
    productionUrls: PRODUCTION_URLS,
  },
});
