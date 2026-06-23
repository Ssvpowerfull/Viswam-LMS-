import * as SecureStore from 'expo-secure-store';
import { getStoredUser, getToken, type AuthUser } from '@/src/lib/api';

const STAY_SIGNED_IN_KEY = 'staySignedIn';

export type CachedSession = {
  token: string;
  user: AuthUser;
};

/** True when the request never reached the server (offline, DNS, timeout). */
export function isNetworkAuthError(status: number): boolean {
  return status === 0;
}

/** Definitive auth rejection — session should end. */
export function isAuthRejection(status: number): boolean {
  return status === 401 || status === 403;
}

export async function readCachedSession(): Promise<CachedSession | null> {
  const [token, user] = await Promise.all([getToken(), getStoredUser()]);
  if (!token || !user) return null;
  return { token, user };
}

export async function isStaySignedInEnabled(): Promise<boolean> {
  const value = await SecureStore.getItemAsync(STAY_SIGNED_IN_KEY);
  return value !== '0';
}

export async function setStaySignedIn(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(STAY_SIGNED_IN_KEY, enabled ? '1' : '0');
}

export async function clearStaySignedIn(): Promise<void> {
  await SecureStore.deleteItemAsync(STAY_SIGNED_IN_KEY);
}
