/** Web client base URL — must be reachable from the phone (LAN IP for local dev). */
export const WEB_APP_URL =
  process.env.EXPO_PUBLIC_WEB_APP_URL?.replace(/\/$/, '') || 'http://localhost:5173';

export function buildWebAppUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${WEB_APP_URL}${normalized}`;
}
