/**
 * Cached / deduplicated auth session fetch — avoids duplicate /api/auth/me on every page.
 */

import { API_BASE_URL } from '@/lib/api-config';
import { clearAuthData, getAuthToken, getUser, setUser } from '@/lib/auth-utils';
import { isAbacusUser, getAbacusUser } from '@/lib/abacus-auth';

const AUTH_CACHE_MS = 90_000;

let cachedUser: unknown = null;
let cachedAt = 0;
let inflight: Promise<unknown> | null = null;

export function peekCachedAuthUser(): unknown {
  if (cachedUser && Date.now() - cachedAt < AUTH_CACHE_MS) return cachedUser;
  return getUser();
}

export function invalidateAuthSessionCache(): void {
  cachedUser = null;
  cachedAt = 0;
  inflight = null;
}

/**
 * Fetch current user once; reuse cache and coalesce parallel calls.
 */
export async function fetchAuthUser(options: { force?: boolean } = {}): Promise<unknown | null> {
  const token = getAuthToken();
  if (!token) {
    invalidateAuthSessionCache();
    return null;
  }

  if (isAbacusUser()) {
    const user = getAbacusUser() || peekCachedAuthUser();
    if (user && typeof user === 'object') {
      cachedUser = user;
      cachedAt = Date.now();
    }
    return user;
  }

  if (!options.force && cachedUser && Date.now() - cachedAt < AUTH_CACHE_MS) {
    return cachedUser;
  }

  if (!options.force && inflight) {
    return inflight;
  }

  inflight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        if (res.status === 401) invalidateAuthSessionCache();
        return peekCachedAuthUser() || null;
      }
      const data = await res.json();
      const user = data?.user ?? null;
      if (user && typeof user === 'object') {
        cachedUser = user;
        cachedAt = Date.now();
        setUser(user as Record<string, unknown>);
      }
      return user;
    } catch {
      return peekCachedAuthUser() || null;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

export type VerifiedSession =
  | { status: 'ok'; user: { role?: string } & Record<string, unknown> }
  | { status: 'signed-out' }
  | { status: 'error' };

/**
 * HUI-012: role check for route guards. Unlike fetchAuthUser it never falls back to
 * localStorage, so an edited stored role cannot pass. Saves the verified user for pages
 * that read getUser() on mount.
 */
export async function verifyAuthSession(): Promise<VerifiedSession> {
  const token = getAuthToken();
  if (!token) return { status: 'signed-out' };
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch {
    return { status: 'error' };
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    // Clear the stale session too, or the sign-in page restores it and sends the user straight back here.
    invalidateAuthSessionCache();
    clearAuthData();
    return { status: 'signed-out' };
  }
  if (!res.ok) return { status: 'error' };
  const data = await res.json().catch(() => null);
  const user = data?.user;
  if (!user || typeof user !== 'object' || typeof user.role !== 'string') return { status: 'error' };
  cachedUser = user;
  cachedAt = Date.now();
  setUser(user as Record<string, unknown>);
  localStorage.setItem('userRole', user.role);
  return { status: 'ok', user };
}
