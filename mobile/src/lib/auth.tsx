import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { router } from 'expo-router';
import {
  abacusLogin,
  clearAbacusAuthSession,
  persistAbacusLogin,
  shouldPreferAbacusLogin,
  shouldTryAbacusAfterLmsFailure,
} from './abacus-api';
import { abacusFetch } from './abacus/fetch';
import { abacusHomePath, isAbacusUser } from './abacus-auth';
import { clearDashboardBootstrapCache } from './student';
import { invalidateAdminContentCache } from './admin-api';
import { invalidateTeacherContentCache } from './teacher-api';
import {
  apiFetch,
  API_BASE_URL,
  AuthUser,
  clearAbacusSession,
  clearStoredUser,
  clearToken,
  getProductLine,
  getStoredUser,
  getToken,
  onAuthExpired,
  onSessionSuperseded,
  refreshAuthToken,
  setStoredUser,
  setToken,
} from './api';
import {
  clearStaySignedIn,
  isAuthRejection,
  isNetworkAuthError,
  readCachedSession,
  setStaySignedIn,
} from './session-persistence';

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; message?: string; user?: AuthUser }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const validateAbacusSession = useCallback(async (stored: AuthUser) => {
    try {
      const res = await abacusFetch('/portal/me');
      if (res.ok) {
        setUser(stored);
        return;
      }
      if (isNetworkAuthError(res.status)) {
        setUser(stored);
        return;
      }
      if (isAuthRejection(res.status)) {
        await clearAbacusAuthSession();
        setUser(null);
        return;
      }
      setUser(stored);
    } catch {
      setUser(stored);
    }
  }, []);

  const validateLmsSession = useCallback(async (stored: AuthUser | null) => {
    await refreshAuthToken();

    const res = await apiFetch<{ success?: boolean; user?: AuthUser }>('/api/auth/me');
    if (res.ok && res.data?.user) {
      const u = { ...res.data.user, role: res.data.user.role || stored?.role } as AuthUser;
      await setStoredUser(u);
      setUser(u);
      return;
    }

    if (isNetworkAuthError(res.status)) {
      if (stored) setUser(stored);
      return;
    }

    if (isAuthRejection(res.status)) {
      await clearToken();
      await clearStoredUser();
      setUser(null);
      return;
    }

    if (stored) setUser(stored);
  }, []);

  const refreshUser = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUser(null);
      return;
    }

    const stored = await getStoredUser();
    const productLine = await getProductLine();

    if (stored) {
      setUser(stored);
    }

    if (productLine === 'ABACUS' || isAbacusUser(stored)) {
      if (!stored) {
        setUser(null);
        return;
      }
      await validateAbacusSession(stored);
      return;
    }

    await validateLmsSession(stored);
  }, [validateAbacusSession, validateLmsSession]);

  useEffect(() => {
    (async () => {
      try {
        const cached = await readCachedSession();
        if (cached) {
          setUser(cached.user);
        }
        await refreshUser();
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshUser]);

  useEffect(() => {
    onSessionSuperseded(async () => {
      setUser(null);
      router.replace('/home');
      Alert.alert(
        'Signed out',
        'This account was used on another device or browser. Please sign in again.',
      );
    });
  }, []);

  useEffect(() => {
    onAuthExpired(async () => {
      setUser(null);
      router.replace('/home');
      Alert.alert(
        'Session expired',
        'Please sign in again to continue watching and using your account.',
      );
    });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshAuthToken().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const trimmed = username.trim();
    const pwd = password.trim();

    if (!trimmed || !pwd) {
      return { ok: false, message: 'Username and password are required' };
    }

    if (shouldPreferAbacusLogin(trimmed)) {
      try {
        const data = await abacusLogin(trimmed, pwd);
        const { user: u } = await persistAbacusLogin({
          token: data.token,
          user: data.user,
        });
        await setStaySignedIn(true);
        setUser(u);
        return { ok: true, user: u };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Login failed',
        };
      }
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmed, email: trimmed, password: pwd }),
      }).catch((err) => {
        const msg = err instanceof Error ? err.message : 'Network request failed';
        throw new Error(
          `${msg}. Cannot reach ${API_BASE_URL} — run ipconfig on your PC, update EXPO_PUBLIC_API_URL in mobile/.env, ensure backend is running, then npx expo start -c.`,
        );
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        message?: string;
      };
      if (!res.ok || !json?.token) {
        const lmsMessage = json?.message || 'Login failed';
        if (shouldTryAbacusAfterLmsFailure(trimmed) && res.status === 401) {
          try {
            const data = await abacusLogin(trimmed, pwd);
            const { user: u } = await persistAbacusLogin({
              token: data.token,
              user: data.user,
            });
            await setStaySignedIn(true);
            setUser(u);
            return { ok: true, user: u };
          } catch {
            return { ok: false, message: lmsMessage };
          }
        }
        return { ok: false, message: lmsMessage };
      }

      await clearAbacusSession();
      await setToken(json.token);
      await setStaySignedIn(true);
      const u = json.user;
      if (u) {
        await setStoredUser(u);
        setUser(u);
        if (u.role === 'teacher') {
          const { fetchTeacherDashboard, fetchTeacherLearningPaths } = await import(
            '@/src/lib/teacher-api'
          );
          void fetchTeacherDashboard().catch(() => {});
          void fetchTeacherLearningPaths().catch(() => {});
        }
      }
      return { ok: true, user: u };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Login failed',
      };
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await clearDashboardBootstrapCache();
      invalidateTeacherContentCache();
      invalidateAdminContentCache();
    } catch {
      // Cache clear is best-effort; logout must still proceed.
    }
    await clearToken();
    await clearStoredUser();
    await clearAbacusSession();
    await clearStaySignedIn();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function roleHomePath(role: string | undefined, user?: AuthUser | null): string {
  if (isAbacusUser(user) || user?.productLine === 'ABACUS') {
    return abacusHomePath(role);
  }
  switch (role) {
    case 'super-admin':
      return '/super-admin/(tabs)';
    case 'admin':
      return '/admin';
    case 'teacher':
      return '/teacher';
    default:
      return '/student';
  }
}

export { abacusHomePath };
