import { PRODUCTION_URLS, WEB_APP_URL } from './production-env';

export { WEB_APP_URL };

export function buildWebAppUrl(path: string): string {
  const base = WEB_APP_URL;
  if (!base || !/^https?:\/\//i.test(base)) {
    console.warn(
      '[web-app-url] Invalid EXPO_PUBLIC_WEB_APP_URL:',
      process.env.EXPO_PUBLIC_WEB_APP_URL,
    );
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${PRODUCTION_URLS.WEB_APP}${normalized}`;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

export function isValidWebAppUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
