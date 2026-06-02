import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, PRODUCTION_API_URL } from './api-config';

export { API_BASE_URL, PRODUCTION_API_URL };

const TOKEN_KEY = 'authToken';
const USER_KEY = 'user';
const PRODUCT_LINE_KEY = 'productLine';
const ABACUS_STUDENT_KEY = 'abacusStudent';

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
    return {
      ok: res.ok,
      status: res.status,
      data: json as T,
      message: (json as { message?: string }).message,
    };
  } catch (err) {
    const hint =
      API_BASE_URL.includes('localhost') || API_BASE_URL.includes('127.0.0.1')
        ? ' On a phone, use your PC LAN IP in EXPO_PUBLIC_API_URL (not localhost).'
        : '';
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message:
        (err instanceof Error ? err.message : 'Network request failed') + hint,
    };
  }
}
