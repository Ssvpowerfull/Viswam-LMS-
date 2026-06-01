/** Web client base URL — must be reachable from the phone (LAN IP for local dev). */
export const WEB_APP_URL = (
  process.env.EXPO_PUBLIC_WEB_APP_URL?.trim().replace(/\/$/, '') ||
  'https://viswam-lms-frontend.vercel.app'
);

export function buildWebAppUrl(path: string): string {
  const base = WEB_APP_URL;
  if (!base || !/^https?:\/\//i.test(base)) {
    console.warn(
      '[web-app-url] Invalid EXPO_PUBLIC_WEB_APP_URL:',
      process.env.EXPO_PUBLIC_WEB_APP_URL,
      '— using production default',
    );
    return `https://viswam-lms-frontend.vercel.app${path.startsWith('/') ? path : `/${path}`}`;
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
