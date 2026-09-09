import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, InteractionManager } from 'react-native';
import { router } from 'expo-router';
import {
  apiFetch,
  API_BASE_URL,
  AuthUser,
  clearAbacusSession,
  clearStoredUser,
  clearToken,
  fetchWithTimeout,
  getStoredUser,
  getToken,
  onAuthExpired,
  onProfileIncomplete,
  onSessionSuperseded,
  refreshAuthToken,
  setStoredUser,
  setToken,
} from './api';
import { startOttProgressSync } from './ott/progress-sync';
import { setScreenCacheOwner } from './screen-cache';
import { clearSessionContentCaches } from './session-content-cache';
import {
  abacusHomePath,
  clearStoredProductChoice,
  getAvailableProducts,
  resolvePostLoginPath,
  resolvePostLoginPathSync,
} from './product-access';
import {
  clearStaySignedIn,
  isAuthRejection,
  isNetworkAuthError,
  readCachedSession,
  setStaySignedIn,
} from './session-persistence';
import { stopModuleUsageTracking } from './module-usage-lifecycle';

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

const RESUME_REFRESH_MS = 30_000;

function productCodesEqual(a?: string[], b?: string[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function authUsersEqual(a: AuthUser | null, b: AuthUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aId = a.id ?? a._id;
  const bId = b.id ?? b._id;
  return (
    aId === bId &&
    a.role === b.role &&
    a.email === b.email &&
    a.fullName === b.fullName &&
    a.username === b.username &&
    a.schoolName === b.schoolName &&
    a.availableProducts?.viswam === b.availableProducts?.viswam &&
    a.availableProducts?.abacus === b.availableProducts?.abacus &&
    productCodesEqual(a.productCodes, b.productCodes)
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(startOttProgressSync, []);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const lastResumeRefreshRef = useRef(0);

  const setUserIfChanged = useCallback((next: AuthUser | null) => {
    // Scope disk caches to this account so another user's data is never read.
    setScreenCacheOwner(next ? String(next.id || next._id || '').trim() || null : null);
    setUser((prev) => (authUsersEqual(prev, next) ? prev : next));
  }, []);

  const validateLmsSession = useCallback(async (stored: AuthUser | null) => {
    let res = await apiFetch<{ success?: boolean; user?: AuthUser; code?: string }>('/api/auth/me');

    if (res.ok && res.data?.user) {
      const u = {
        ...res.data.user,
        role: res.data.user.role || stored?.role,
      } as AuthUser;
      if (!getAvailableProducts(u).abacus) {
        await clearStoredProductChoice();
        await clearAbacusSession();
      }
      await setStoredUser(u);
      setUserIfChanged(u);
      return;
    }

    if (isNetworkAuthError(res.status)) {
      if (stored) setUserIfChanged(stored);
      return;
    }

    if (res.status === 401 && res.data?.code !== 'SESSION_SUPERSEDED') {
      const refreshed = await refreshAuthToken();
      if (refreshed) {
        res = await apiFetch<{ success?: boolean; user?: AuthUser; code?: string }>('/api/auth/me');
        if (res.ok && res.data?.user) {
          const u = {
            ...res.data.user,
            role: res.data.user.role || stored?.role,
          } as AuthUser;
          if (!getAvailableProducts(u).abacus) {
            await clearStoredProductChoice();
            await clearAbacusSession();
          }
          await setStoredUser(u);
          setUserIfChanged(u);
          return;
        }
      }
    }

    if (isAuthRejection(res.status)) {
      await clearToken();
      await clearStoredUser();
      setUserIfChanged(null);
      return;
    }

    if (stored) setUserIfChanged(stored);
  }, [setUserIfChanged]);

  const refreshUser = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUserIfChanged(null);
      return;
    }

    const stored = await getStoredUser();

    if (stored) {
      setUserIfChanged(stored);
    }

    await validateLmsSession(stored);
  }, [validateLmsSession, setUserIfChanged]);

  useEffect(() => {
    (async () => {
      try {
        const cached = await readCachedSession();
        if (cached) {
          setUserIfChanged(cached.user);
          // Show the app immediately; validate session in the background.
          setLoading(false);
          void refreshUser();
          return;
        }
        await refreshUser();
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshUser]);

  useEffect(() => {
    onSessionSuperseded(async () => {
      try {
        await clearSessionContentCaches();
      } catch {
        /* ignore */
      }
      setUserIfChanged(null);
      router.replace('/home');
      Alert.alert(
        'Signed out',
        'This account was used on another device or browser. Please sign in again.',
      );
    });
  }, [setUserIfChanged]);

  useEffect(() => {
    onAuthExpired(async () => {
      try {
        await clearSessionContentCaches();
      } catch {
        /* ignore */
      }
      setUserIfChanged(null);
      router.replace('/home');
      Alert.alert(
        'Session expired',
        'Please sign in again to continue watching and using your account.',
      );
    });
  }, [setUserIfChanged]);

  useEffect(() => {
    onProfileIncomplete(async () => {
      router.replace('/student/complete-profile');
    });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();
      if (now - lastResumeRefreshRef.current < RESUME_REFRESH_MS) return;
      lastResumeRefreshRef.current = now;
      void (async () => {
        try {
          await refreshAuthToken();
          await refreshUser();
        } catch {
          /* ignore */
        }
      })();
    });
    return () => sub.remove();
  }, [refreshUser]);

  const signIn = useCallback(async (username: string, password: string) => {
    const trimmed = username.trim();
    const pwd = password.trim();

    if (!trimmed || !pwd) {
      return { ok: false, message: 'Username and password are required' };
    }

    try {
      const res = await fetchWithTimeout(
        `${API_BASE_URL}/api/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: trimmed, email: trimmed, password: pwd }),
        },
        30_000,
      ).catch((err) => {
        const msg = err instanceof Error ? err.message : 'Network request failed';
        throw new Error(
          `${msg}. Cannot reach ${API_BASE_URL} - ensure backend is running (cd backend && npm start), phone and PC on same Wi‑Fi, then reload the app.`,
        );
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AuthUser;
        message?: string;
      };
      if (!res.ok || !json?.token) {
        return { ok: false, message: json?.message || 'Login failed' };
      }

      // Parallel: independent cache clears; token must land before prefetches run.
      await Promise.all([
        clearAbacusSession(),
        clearStoredProductChoice(),
        clearSessionContentCaches(),
      ]);
      await setToken(json.token);
      void setStaySignedIn(true);
      const u = json.user;
      if (u) {
        void setStoredUser(u);
        setUserIfChanged(u);
        InteractionManager.runAfterInteractions(() => {
          // Warm only what the landing dashboard needs right now. The heavier
          // My Programs catalog prefetch is delayed so its JSON parsing and
          // sorting never competes with the dashboard's first paint/taps.
          if (u.role === 'teacher') {
            void import('@/src/lib/teacher-api').then(({ fetchTeacherDashboard }) => {
              void fetchTeacherDashboard().catch(() => {});
            });
          }
          if (u.role === 'admin') {
            void import('@/src/lib/admin-api').then(({ fetchAdminProductWorkspace }) => {
              void fetchAdminProductWorkspace().catch(() => {});
            });
          }
          if (u.role === 'student') {
            void import('@/src/lib/student').then(
              ({ fetchDashboardBootstrap, hydrateStudentDashboardFromDisk, hydrateStudentLearningPathsFromScreenCache }) => {
                void Promise.all([
                  hydrateStudentDashboardFromDisk(),
                  hydrateStudentLearningPathsFromScreenCache(),
                ]).then(() => {
                  void fetchDashboardBootstrap().catch(() => {});
                });
              },
            );
          }

          setTimeout(() => {
            const audience =
              u.role === 'teacher' || u.role === 'admin' || u.role === 'student' ? u.role : null;
            if (audience) {
              void import('@/src/lib/paths-prefetch').then(({ prefetchPathsBrowseData }) => {
                prefetchPathsBrowseData(audience, { force: true });
              });
            }
            if (u.role === 'student') {
              void import('@/src/lib/exam-api').then(({ fetchStudentExamsBootstrap }) => {
                void fetchStudentExamsBootstrap().catch(() => {});
              });
            }
          }, 1500);
        });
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
    await stopModuleUsageTracking('logout');
    try {
      const { unregisterPushTokenFromBackend } = await import('@/src/lib/push-notifications');
      await unregisterPushTokenFromBackend();
    } catch {
      // Push unregister is best-effort.
    }
    try {
      await clearSessionContentCaches();
    } catch {
      // Cache clear is best-effort; logout must still proceed.
    }
    await clearToken();
    await clearStoredUser();
    await clearAbacusSession();
    await clearStaySignedIn();
    setUserIfChanged(null);
  }, [setUserIfChanged]);

  const authValue = useMemo(
    () => ({ user, loading, signIn, signOut, refreshUser }),
    [user, loading, signIn, signOut, refreshUser],
  );

  return <AuthContext.Provider value={authValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export function roleHomePath(role: string | undefined, user?: AuthUser | null): string {
  if (role === 'super-admin') return '/super-admin/(tabs)';
  if (role === 'admin') return '/admin';
  switch (role) {
    case 'teacher':
      return '/teacher';
    default:
      return '/student';
  }
}

export { abacusHomePath, resolvePostLoginPath, resolvePostLoginPathSync };
