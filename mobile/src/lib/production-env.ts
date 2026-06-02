/**
 * Production defaults baked into release builds when EAS env / .env is unset.
 * Override at build time with EXPO_PUBLIC_* (see mobile/.env.example).
 */
export const PRODUCTION_URLS = {
  API: 'http://206.189.179.75:5000',
  WEB_APP: 'https://viswam-lms-frontend.vercel.app',
  ABACUS_API: 'https://viswam-abacus-backend-production.up.railway.app',
} as const;

export function readExpoPublicEnv(
  key: 'EXPO_PUBLIC_API_URL' | 'EXPO_PUBLIC_WEB_APP_URL' | 'EXPO_PUBLIC_ABACUS_API_URL',
  fallback: string,
): string {
  const raw = process.env[key]?.trim();
  if (!raw) return fallback.replace(/\/$/, '');
  return raw.replace(/\/$/, '');
}

export const API_BASE_URL = readExpoPublicEnv('EXPO_PUBLIC_API_URL', PRODUCTION_URLS.API);

export const WEB_APP_URL = readExpoPublicEnv('EXPO_PUBLIC_WEB_APP_URL', PRODUCTION_URLS.WEB_APP);

export const ABACUS_API_BASE_URL = readExpoPublicEnv(
  'EXPO_PUBLIC_ABACUS_API_URL',
  PRODUCTION_URLS.ABACUS_API,
);

/** Hostnames that may use HTTP (LMS API on DigitalOcean). */
export const INSECURE_HTTP_HOSTS = ['206.189.179.75'] as const;
