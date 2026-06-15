import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

// ---------------------------------------------------------------------------
// API URLs (single source — override locally via mobile/.env EXPO_PUBLIC_*)
// ---------------------------------------------------------------------------

export const PRODUCTION_URLS = {
  /** LMS backend (login, periods, super-admin, uploads) */
  API: 'http://68.183.90.4:5000',
  /** Web client loaded in WebView */
  WEB_APP: 'https://viswam-lms-frontend.vercel.app',
  /** Abacus API (Railway) */
  ABACUS_API: 'https://viswam-abacus-backend-production.up.railway.app',
} as const;

function readExpoPublicEnv(
  key: 'EXPO_PUBLIC_API_URL' | 'EXPO_PUBLIC_WEB_APP_URL' | 'EXPO_PUBLIC_ABACUS_API_URL',
  fallback: string,
): string {
  const raw = process.env[key]?.trim();
  if (!raw) return fallback.replace(/\/$/, '');
  return raw.replace(/\/$/, '');
}

/** Main LMS API — override with EXPO_PUBLIC_API_URL in .env or eas.json */
export const API_BASE_URL = readExpoPublicEnv('EXPO_PUBLIC_API_URL', PRODUCTION_URLS.API);

/** @deprecated Alias for PRODUCTION_URLS.API */
export const PRODUCTION_API_URL = PRODUCTION_URLS.API;

/** Web app base URL — override with EXPO_PUBLIC_WEB_APP_URL */
export const WEB_APP_URL = readExpoPublicEnv('EXPO_PUBLIC_WEB_APP_URL', PRODUCTION_URLS.WEB_APP);

/** Abacus API — override with EXPO_PUBLIC_ABACUS_API_URL */
export const ABACUS_API_BASE_URL = readExpoPublicEnv(
  'EXPO_PUBLIC_ABACUS_API_URL',
  PRODUCTION_URLS.ABACUS_API,
);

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
  category?: string;
  level?: string;
  className?: string;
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

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

let sessionSupersededHandler: (() => void | Promise<void>) | null = null;

export function onSessionSuperseded(handler: () => void | Promise<void>): void {
  sessionSupersededHandler = handler;
}

export function withCacheBust(path: string): string {
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}_=${Date.now()}`;
}

export async function getStoredUser(): Promise<AuthUser | null> {
  const raw = await SecureStore.getItemAsync(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function setStoredUser(user: AuthUser): Promise<void> {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
}

export async function clearStoredUser(): Promise<void> {
  await SecureStore.deleteItemAsync(USER_KEY);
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

export async function apiFetch<T = unknown>(
  endpoint: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T; message?: string }> {
  const token = await getToken();
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers as Record<string, string>),
      },
    });

    const json = await res.json().catch(() => ({}));
    if (res.status === 401 && token && (json as { code?: string }).code === 'SESSION_SUPERSEDED') {
      await clearToken();
      await clearStoredUser();
      if (sessionSupersededHandler) {
        await sessionSupersededHandler();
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
    const isLocal =
      API_BASE_URL.includes('localhost') ||
      API_BASE_URL.includes('127.0.0.1') ||
      /192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\./.test(API_BASE_URL);
    const hint = isLocal
      ? `\n\nCannot reach ${API_BASE_URL}. On your PC run ipconfig, update EXPO_PUBLIC_API_URL in mobile/.env with the IPv4 address, ensure backend is running (cd backend && npm start), then restart Expo: npx expo start -c.`
      : `\n\nCannot reach ${API_BASE_URL}. Check your internet connection or try again later.`;
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message: base + hint,
    };
  }
}
