import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import {
  abacusLogin,
  clearAbacusAuthSession,
  isAbacusLogin,
  persistAbacusLogin,
} from './abacus-api';
import { fetchAbacusPortalMe } from './abacus/portal';
import { abacusHomePath, isAbacusUser } from './abacus-auth';
import { clearDashboardBootstrapCache } from './student';
import {
  apiFetch,
  AuthUser,
  clearAbacusSession,
  clearStoredUser,
  clearToken,
  getProductLine,
  getStoredUser,
  getToken,
  onSessionSuperseded,
  setStoredUser,
  setToken,
} from './api';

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

  const refreshUser = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUser(null);
      return;
    }

    const stored = await getStoredUser();
    const productLine = await getProductLine();

    if (productLine === 'ABACUS' || isAbacusUser(stored)) {
      if (!token) {
        setUser(null);
        return;
      }
      if (stored) {
        try {
          await fetchAbacusPortalMe();
          setUser(stored);
        } catch {
          await clearAbacusAuthSession();
          setUser(null);
        }
      }
      return;
    }

    const res = await apiFetch<{ success?: boolean; user?: AuthUser }>('/api/auth/me');
    if (res.ok && res.data?.user) {
      const u = { ...res.data.user, role: res.data.user.role || stored?.role } as AuthUser;
      await setStoredUser(u);
      setUser(u);
    } else if (stored) {
      setUser(stored);
    } else {
      await clearToken();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await refreshUser();
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshUser]);

  useEffect(() => {
    onSessionSuperseded(async () => {
      setUser(null);
      router.replace('/login');
      Alert.alert(
        'Signed out',
        'This account was used on another device or browser. Please sign in again.',
      );
    });
  }, []);

  const signIn = useCallback(async (username: string, password: string) => {
    const trimmed = username.trim();
    const pwd = password.trim();

    if (!trimmed || !pwd) {
      return { ok: false, message: 'Username and password are required' };
    }

    if (isAbacusLogin(trimmed)) {
      try {
        const data = await abacusLogin(trimmed, pwd);
        const { user: u } = await persistAbacusLogin({
          token: data.token,
          user: data.user,
        });
        setUser(u);
        return { ok: true, user: u };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Login failed',
        };
      }
    }

    const res = await apiFetch<{ token?: string; user?: AuthUser; message?: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username: trimmed, email: trimmed, password: pwd }),
      },
    );
    if (!res.ok || !res.data?.token) {
      return { ok: false, message: res.message || res.data?.message || 'Login failed' };
    }
    await setToken(res.data.token);
    const u = res.data.user;
    if (u) {
      await setStoredUser(u);
      setUser(u);
    }
    return { ok: true, user: u };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await clearDashboardBootstrapCache();
    } catch {
      // Cache clear is best-effort; logout must still proceed.
    }
    await clearToken();
    await clearStoredUser();
    await clearAbacusSession();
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
