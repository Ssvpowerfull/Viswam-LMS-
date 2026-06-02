/** Web client base URL — must be reachable from the phone (LAN IP for local dev). */
const DEFAULT_WEB_APP_URL = 'http://localhost:5173';

export const WEB_APP_URL = (
  process.env.EXPO_PUBLIC_WEB_APP_URL?.trim().replace(/\/$/, '') ||
  DEFAULT_WEB_APP_URL
);

export function buildWebAppUrl(path: string): string {
  const base = WEB_APP_URL;
  if (!base || !/^https?:\/\//i.test(base)) {
    console.warn(
      '[web-app-url] Invalid EXPO_PUBLIC_WEB_APP_URL:',
      process.env.EXPO_PUBLIC_WEB_APP_URL,
    );
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${DEFAULT_WEB_APP_URL}${normalized}`;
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
