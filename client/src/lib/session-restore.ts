import { API_BASE_URL } from '@/lib/api-config';
import { refreshAuthToken } from '@/lib/auth-refresh';
import {
  clearAuthData,
  getAuthToken,
  getUser,
  setUser,
} from '@/lib/auth-utils';
import { applyDesktopAppShellClass } from '@/lib/desktop-app-shell';

export type RestoredSessionUser = {
  role: string;
  email?: string;
  availableProducts?: { viswam: boolean; abacus: boolean };
};

/** Try to restore a saved login when the app reopens (desktop + web). */
export async function restorePersistedSession(): Promise<RestoredSessionUser | null> {
  if (typeof window === 'undefined') return null;

  const token = getAuthToken();
  if (!token) return null;

  const cachedUser = getUser() as RestoredSessionUser | null;

  try {
    let res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${getAuthToken()}` },
      cache: 'no-store',
    });

    if (res.status === 401) {
      const body = (await res.clone().json().catch(() => ({}))) as { code?: string };
      if (body.code === 'SESSION_SUPERSEDED') {
        clearAuthData();
        return null;
      }
      const refreshed = await refreshAuthToken();
      if (refreshed) {
        res = await fetch(`${API_BASE_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${getAuthToken()}` },
          cache: 'no-store',
        });
      }
    }

    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { user?: RestoredSessionUser };
      if (data.user) {
        setUser(data.user);
        if (data.user.role) localStorage.setItem('userRole', data.user.role);
        applyDesktopAppShellClass();
        return data.user;
      }
    }

    if (res.status === 0 || res.status >= 500) {
      return cachedUser;
    }

    if (res.status === 401 || res.status === 403) {
      clearAuthData();
      return null;
    }

    return cachedUser;
  } catch {
    return cachedUser;
  }
}
