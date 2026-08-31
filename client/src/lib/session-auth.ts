import { stopModuleUsageTracking } from './module-usage-lifecycle';

/** Clear local auth and redirect when another device took over this login. */
export function handleSessionSuperseded(
  status: number,
  body?: { code?: string; message?: string },
): boolean {
  if (status !== 401 || body?.code !== 'SESSION_SUPERSEDED') return false;

  // Another device took over this login: stop the usage clock before the token
  // is dropped, so no elapsed time keeps ticking client-side.
  stopModuleUsageTracking('superseded');

  try {
    localStorage.removeItem('authToken');
    localStorage.removeItem('user');
    localStorage.removeItem('userRole');
  } catch {
    /* ignore */
  }

  if (typeof window !== 'undefined') {
    // Native app (APK/iOS webview): signal the shell to open its own login screen.
    try {
      const w = window as Window & {
        ReactNativeWebView?: { postMessage: (msg: string) => void };
      };
      w.ReactNativeWebView?.postMessage(
        JSON.stringify({ type: 'viswam-native-logout', reason: 'session' }),
      );
    } catch {
      /* ignore */
    }

    const base = window.location.pathname.startsWith('/auth') ? '' : '/auth/login';
    const qs = new URLSearchParams({
      reason: 'session',
      message:
        body?.message ||
        'You were signed out because this account was used on another device or browser.',
    });
    window.location.href = `${base}?${qs.toString()}`;
  }
  return true;
}
