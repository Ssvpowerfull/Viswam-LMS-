import type { ConfigContext, ExpoConfig } from 'expo/config';

/** HTTP LMS API host — keep in sync with `src/lib/api.ts` → PRODUCTION_URLS */
const INSECURE_HTTP_HOSTS = ['206.189.179.75', '192.168.200.220', 'localhost'] as const;

const PRODUCTION_URLS = {
  API: 'http://206.189.179.75:5000',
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
  name: 'VISWAM LMS',
  slug: 'viswam-lms',
  version: '1.0.0',
  orientation: 'landscape',
  icon: './assets/images/icon.png',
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
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        resizeMode: 'contain',
        backgroundColor: '#070B12',
      },
    ],
    'expo-secure-store',
    'expo-screen-orientation',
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
      projectId: 'a2dd0fd0-9a12-4f1e-9daf-039d9aada1b5',
    },
    productionUrls: PRODUCTION_URLS,
  },
});
