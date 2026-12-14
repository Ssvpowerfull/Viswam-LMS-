import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { isPrivateLanHost, resolveDevBaseUrl, resolveWebAppBaseUrl } from '@/src/lib/dev-host';

// ---------------------------------------------------------------------------
// API URLs (single source - override locally via mobile/.env EXPO_PUBLIC_*)
// ---------------------------------------------------------------------------

export const PRODUCTION_URLS = {
  /** LMS backend (login, periods, super-admin, uploads, abacus). HUI-021: HTTPS only; real domain pending (B1). */
  API: 'https://skillhour-api-production.up.railway.app',
  /** Web client loaded in WebView */
  WEB_APP: 'https://viswam-lms-frontend.vercel.app',
} as const;

const DEV_PORTS = { API: 5000, WEB: 5173 } as const;

/** Main LMS API - LAN host auto-detected in Expo Go; override port via .env */
export const API_BASE_URL = resolveDevBaseUrl(
  process.env.EXPO_PUBLIC_API_URL,
  PRODUCTION_URLS.API,
  DEV_PORTS.API,
);

if (typeof __DEV__ !== 'undefined' && __DEV__) {
  try {
    const host = new URL(API_BASE_URL).hostname;
    if (host === '68.183.90.4' || host === '206.189.179.75') {
      // eslint-disable-next-line no-console
      console.error(
        `[api] Refusing production host in Expo Go (${API_BASE_URL}). ` +
          'OMR is local-only. Restart Metro with: npx expo start -c',
      );
    } else {
      // eslint-disable-next-line no-console
      console.log(`[api] Using ${API_BASE_URL}`);
    }
  } catch {
    /* ignore */
  }
}

/** @deprecated Alias for PRODUCTION_URLS.API */
export const PRODUCTION_API_URL = PRODUCTION_URLS.API;

/**
 * Web app base URL for WebView modules (super-admin, student web parity).
 * Defaults to production Vercel in Expo Go - set EXPO_PUBLIC_WEB_APP_URL to a LAN
 * Vite URL only when you intentionally run `cd client && npm run dev -- --host`.
 */
export const WEB_APP_URL = resolveWebAppBaseUrl(
  process.env.EXPO_PUBLIC_WEB_APP_URL,
  PRODUCTION_URLS.WEB_APP,
);

/** Direct VPS URL for large OTT uploads (bypasses any API proxy size limits). */
export function resolveUploadApiBaseUrl(): string {
  const direct = process.env.EXPO_PUBLIC_UPLOAD_API_URL?.trim();
  if (direct) return direct.replace(/\/$/, '');
  return API_BASE_URL;
}

/** Abacus API - same backend as main LMS. */
export const ABACUS_API_BASE_URL = API_BASE_URL;

export const INSECURE_HTTP_HOSTS = ['68.183.90.4', '206.189.179.75'] as const;

// ---------------------------------------------------------------------------
// Auth storage + fetch
// ---------------------------------------------------------------------------

const TOKEN_KEY = 'authToken';
const USER_KEY = 'user';
const PRODUCT_LINE_KEY = 'productLine';
const ABACUS_STUDENT_KEY = 'abacusStudent';

export type UserRole = 'student' | 'admin' | 'teacher' | 'super-admin';

export type AuthUser = {
  _id?: string;
  id?: string;
  email?: string;
  username?: string;
  fullName?: string;
  role: UserRole;
  schoolName?: string;
  isSuperAdminOwner?: boolean;
  superAdminModules?: string[] | null;
  productLine?: 'ABACUS' | string;
  availableProducts?: { viswam: boolean; abacus: boolean };
  productCodes?: string[];
  category?: string;
  level?: string;
  className?: string;
  firstLogin?: boolean;
  profileCompleted?: boolean;
  temporaryPassword?: boolean;
  phone?: string;
  parentPhone?: string;
  profilePhoto?: string;
};

export type AbacusStudentBlob = {
  id: string;
  username: string;
  name: string;
  email: string;
  category: string;
  level: string;
  rank: number;
  role: string;
};

let tokenMem: string | null | undefined;

export async function getToken(): Promise<string | null> {
  if (tokenMem !== undefined) return tokenMem;
  try {
    const secure = await SecureStore.getItemAsync(TOKEN_KEY);
    if (secure) {
      tokenMem = secure;
      return secure;
    }
  } catch {
    /* fall through */
  }
  try {
    const stored = await AsyncStorage.getItem(TOKEN_KEY);
    tokenMem = stored;
    return stored;
  } catch {
    tokenMem = null;
    return null;
  }
}

export async function setToken(token: string): Promise<void> {
  tokenMem = token;
  await AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  tokenMem = null;
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
}

let sessionSupersededHandler: (() => void | Promise<void>) | null = null;
let authExpiredHandler: (() => void | Promise<void>) | null = null;
let profileIncompleteHandler: (() => void | Promise<void>) | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function onSessionSuperseded(handler: () => void | Promise<void>): void {
  sessionSupersededHandler = handler;
}

export function onAuthExpired(handler: () => void | Promise<void>): void {
  authExpiredHandler = handler;
}

export function onProfileIncomplete(handler: () => void | Promise<void>): void {
  profileIncompleteHandler = handler;
}

async function clearAuthSession(): Promise<void> {
  try {
    const { stopModuleUsageTracking } = await import('./module-usage-lifecycle');
    await stopModuleUsageTracking('superseded');
  } catch {
    /* tracking must never block sign-out */
  }
  await clearToken();
  await clearStoredUser();
}

/** Silently renew JWT when still logged in (Netflix-style stay signed in). */
export async function refreshAuthToken(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  const token = await getToken();
  if (!token) return false;

  refreshInFlight = (async () => {
    const tokenAtStart = token;
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAtStart}` },
      }, 10_000);
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        token?: string;
        code?: string;
        message?: string;
      };

      if (res.ok && json.token) {
        await setToken(json.token);
        return true;
      }

      const stillCurrent = (await getToken()) === tokenAtStart;
      if (!stillCurrent) return false;

      if (res.status === 401 && json.code === 'SESSION_SUPERSEDED') {
        await clearAuthSession();
        if (sessionSupersededHandler) await sessionSupersededHandler();
        return false;
      }

      return false;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function isAuthRetry(options: RequestInit): boolean {
  const headers = options.headers as Record<string, string> | undefined;
  return headers?.['X-Auth-Retry'] === '1';
}

function withAuthRetry(options: RequestInit): RequestInit {
  return {
    ...options,
    headers: {
      ...(options.headers as Record<string, string>),
      'X-Auth-Retry': '1',
    },
  };
}

/** Desktop has no abort timeout; mobile keeps one but longer to avoid false failures on LAN/VPS. */
const DEFAULT_FETCH_TIMEOUT_MS = 45_000;

/** Prevent indefinite hangs when the API is slow or unreachable (common on mobile data). */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const externalSignal = options.signal;
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function shouldRefreshAfter401(endpoint: string, status: number, json: unknown, retried: boolean): boolean {
  if (retried || status !== 401) return false;
  if (endpoint.includes('/api/auth/login') || endpoint.includes('/api/auth/refresh')) return false;
  const code = (json as { code?: string })?.code;
  if (code === 'SESSION_SUPERSEDED') return false;
  return true;
}

export type AuthFailureAction = 'superseded' | 'refresh-and-retry' | 'failed';

/** Shared auth recovery for binary/media fetches that bypass apiFetch. */
export async function respondToAuthFailure(
  status: number,
  json: unknown,
  retried: boolean,
  url: string,
): Promise<AuthFailureAction> {
  if (status !== 401) return 'failed';
  const code = (json as { code?: string })?.code;
  if (code === 'SESSION_SUPERSEDED') {
    await clearAuthSession();
    if (sessionSupersededHandler) await sessionSupersededHandler();
    return 'superseded';
  }
  if (shouldRefreshAfter401(url, status, json, retried)) {
    const refreshed = await refreshAuthToken();
    if (refreshed) return 'refresh-and-retry';
  }
  return 'failed';
}

export function withCacheBust(path: string): string {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}_=${Date.now()}`;
}

let userMem: AuthUser | null | undefined;

export async function getStoredUser(): Promise<AuthUser | null> {
  if (userMem !== undefined) return userMem;
  // Profile JSON lives in AsyncStorage (can exceed iOS SecureStore ~2KB limit).
  try {
    const backup = await AsyncStorage.getItem(USER_KEY);
    if (backup) {
      try {
        const parsed = JSON.parse(backup) as AuthUser;
        userMem = parsed;
        return parsed;
      } catch {
        /* try legacy SecureStore */
      }
    }
  } catch {
    /* try legacy SecureStore */
  }
  try {
    const raw = await SecureStore.getItemAsync(USER_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as AuthUser;
        userMem = parsed;
        // Migrate off SecureStore so oversized profiles stop warning.
        await AsyncStorage.setItem(USER_KEY, raw).catch(() => {});
        await SecureStore.deleteItemAsync(USER_KEY).catch(() => {});
        return parsed;
      } catch {
        /* fall through */
      }
    }
  } catch {
    /* fall through */
  }
  userMem = null;
  return null;
}

export async function setStoredUser(user: AuthUser): Promise<void> {
  userMem = user;
  const serialized = JSON.stringify(user);
  await AsyncStorage.setItem(USER_KEY, serialized);
  // Do not mirror full profile into SecureStore — iOS warns/fails above ~2048 bytes.
  await SecureStore.deleteItemAsync(USER_KEY).catch(() => {});
}

export async function clearStoredUser(): Promise<void> {
  userMem = null;
  await AsyncStorage.removeItem(USER_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(USER_KEY).catch(() => {});
}

export async function getProductLine(): Promise<string | null> {
  return SecureStore.getItemAsync(PRODUCT_LINE_KEY);
}

export async function setProductLine(line: string): Promise<void> {
  await SecureStore.setItemAsync(PRODUCT_LINE_KEY, line);
}

export async function clearProductLine(): Promise<void> {
  await SecureStore.deleteItemAsync(PRODUCT_LINE_KEY);
}

export async function getAbacusStudentBlob(): Promise<AbacusStudentBlob | null> {
  const raw = await AsyncStorage.getItem(ABACUS_STUDENT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AbacusStudentBlob;
  } catch {
    return null;
  }
}

export async function setAbacusStudentBlob(student: AbacusStudentBlob): Promise<void> {
  await AsyncStorage.setItem(ABACUS_STUDENT_KEY, JSON.stringify(student));
}

export async function clearAbacusStudentBlob(): Promise<void> {
  await AsyncStorage.removeItem(ABACUS_STUDENT_KEY);
}

export async function clearAbacusSession(): Promise<void> {
  await clearProductLine();
  await clearAbacusStudentBlob();
}

/** Unwrap `{ success, data }` envelopes from LMS API responses. */
export function unwrapApiData<T>(payload: unknown): T | null {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data?: T }).data ?? null;
  }
  return (payload as T) ?? null;
}

/** Extract array payloads from LMS API responses. */
export function unwrapApiRows<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const data = unwrapApiData<unknown>(payload);
  if (Array.isArray(data)) return data as T[];
  return [];
}

export async function apiFetch<T = unknown>(
  endpoint: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T; message?: string }> {
  const token = await getToken();
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const retried = isAuthRetry(options);

  try {
    const res = await fetchWithTimeout(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers as Record<string, string>),
      },
    });

    const json = await res.json().catch(() => ({}));

    if (res.status === 401 && token && (json as { code?: string }).code === 'SESSION_SUPERSEDED') {
      await clearAuthSession();
      if (sessionSupersededHandler) {
        await sessionSupersededHandler();
      }
      return {
        ok: false,
        status: res.status,
        data: json as T,
        message: (json as { message?: string }).message,
      };
    }

    if (res.status === 403 && (json as { code?: string }).code === 'PROFILE_INCOMPLETE') {
      if (profileIncompleteHandler) {
        await profileIncompleteHandler();
      }
      return {
        ok: false,
        status: res.status,
        data: json as T,
        message: (json as { message?: string }).message,
      };
    }

    if (shouldRefreshAfter401(endpoint, res.status, json, retried)) {
      const refreshed = await refreshAuthToken();
      if (refreshed) {
        return apiFetch<T>(endpoint, withAuthRetry(options));
      }
    }

    return {
      ok: res.ok,
      status: res.status,
      data: json as T,
      message: (json as { message?: string }).message,
    };
  } catch (err) {
    const base = err instanceof Error ? err.message : 'Network request failed';
    let isLocal = false;
    try {
      isLocal = isPrivateLanHost(new URL(API_BASE_URL).hostname);
    } catch {
      isLocal =
        API_BASE_URL.includes('localhost') ||
        API_BASE_URL.includes('127.0.0.1') ||
        /192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\./.test(API_BASE_URL);
    }
    const hint = isLocal
      ? `\n\nCannot reach ${API_BASE_URL}. Ensure the backend is running on your PC (cd backend && npm start), phone and PC are on the same Wi‑Fi, then reload the app (no .env IP edit needed - Expo uses your current LAN IP).`
      : `\n\nCannot reach ${API_BASE_URL}. Check your internet connection or try again later.`;
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message: base + hint,
    };
  }
}
