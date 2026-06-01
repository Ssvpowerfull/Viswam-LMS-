import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'authToken';
const USER_KEY = 'user';
const PRODUCT_LINE_KEY = 'productLine';
const ABACUS_STUDENT_KEY = 'abacusStudent';

/** Production LMS API on DigitalOcean (override in `.env` for local dev). */
export const PRODUCTION_API_URL = 'http://206.189.179.75:5000';

/**
 * Set `EXPO_PUBLIC_API_URL` in `.env`:
 * - Production / Expo Go on phone: DigitalOcean URL above
 * - Local backend on simulator: http://localhost:5000
 * - Physical device + local backend: http://YOUR_LAN_IP:5000
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || PRODUCTION_API_URL;

export type UserRole = 'student' | 'admin' | 'teacher' | 'super-admin';

export type AuthUser = {
  _id?: string;
  id?: string;
  email?: string;
  fullName?: string;
  role: UserRole;
  schoolName?: string;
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

export async function apiFetch<T = unknown>(
  endpoint: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T; message?: string }> {
  const token = await getToken();
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers as Record<string, string>),
    },
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok,
    status: res.status,
    data: json as T,
    message: (json as { message?: string }).message,
  };
}

export function resolveMediaUrl(fileUrl: string): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) return fileUrl;
  return fileUrl.startsWith('/') ? `${API_BASE_URL}${fileUrl}` : `${API_BASE_URL}/${fileUrl}`;
}
