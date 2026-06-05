const WEB_AUTH_PATHS = new Set(['/', '/signin', '/login', '/auth/login', '/auth/register']);

/** True when the loaded web URL is an auth screen — native app should own login. */
export function isWebAuthUrl(url: string): boolean {
  try {
    const pathname = new URL(url).pathname.replace(/\/$/, '') || '/';
    return WEB_AUTH_PATHS.has(pathname);
  } catch {
    return /\/(signin|login|auth\/login|auth\/register)(\?|#|$)/.test(url);
  }
}
