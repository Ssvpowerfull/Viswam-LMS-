import { isDesktopApp } from '@/lib/is-desktop-app';

/** Primary login route — desktop exe uses `/` (full reload to /auth/login can blank the shell). */
export function resolveAppLoginPath(): string {
  return isDesktopApp() ? '/' : '/auth/login';
}

/** SPA-friendly navigation inside the desktop exe; full reload elsewhere when needed. */
export function navigateAppTo(path: string): void {
  if (typeof window === 'undefined') return;
  if (isDesktopApp()) {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
    return;
  }
  window.location.href = path;
}
