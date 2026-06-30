import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Eye, EyeOff, Mail, Lock, Loader2 } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api-config';
import { clearAbacusPortalStorage } from '@/lib/abacus-auth';
import { setAuthToken, setUser, getAuthToken } from '@/lib/auth-utils';
import { clearStoredProductChoice, resolvePostLoginPath, enterAbacusPortal, enterViswamPortal } from '@/lib/product-access';
import { invalidateAuthSessionCache } from '@/lib/auth-session';
import { invalidateDashboardBootstrapCache, fetchDashboardBootstrap } from '@/lib/dashboard-bootstrap';
import { restorePersistedSession } from '@/lib/session-restore';
import { AuthSplitLayout } from '@/components/layout/AuthSplitLayout';
import { AuthDesktopLayout } from '@/components/layout/AuthDesktopLayout';
import { usePageTitle } from '@/hooks/use-page-title';
import { PRODUCT_NAME } from '@/lib/brand';
import { isViswamNativeShell } from '@/lib/native-shell';
import { isDesktopApp } from '@/lib/is-desktop-app';

const Login = () => {
  usePageTitle('Login');
  const [, setLocation] = useLocation();
  const [formData, setFormData] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [restoringSession, setRestoringSession] = useState(() => Boolean(getAuthToken()));
  const [error, setError] = useState('');
  const [nativeShell] = useState(() => isViswamNativeShell());
  const desktopApp = isDesktopApp();

  const redirectAfterLogin = useCallback((user: { role: string; availableProducts?: { viswam: boolean; abacus: boolean } }) => {
    clearStoredProductChoice();
    clearAbacusPortalStorage();
    const path = resolvePostLoginPath(user);
    if (path.startsWith('/abacus')) {
      enterAbacusPortal();
    } else if (user.role === 'student' || user.role === 'teacher') {
      enterViswamPortal();
    }
    setLocation(path);
  }, [setLocation]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('reason') === 'session') {
      setRestoringSession(false);
      setError(
        params.get('message') ||
          'You were signed out because this account was used on another device or browser.',
      );
    }
  }, []);

  useEffect(() => {
    if (nativeShell || !getAuthToken()) {
      setRestoringSession(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      const user = await restorePersistedSession();
      if (cancelled) return;
      setRestoringSession(false);
      if (user) {
        redirectAfterLogin(user);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [nativeShell, redirectAfterLogin]);

  if (nativeShell) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--background)] px-6">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--brand-emerald)] mb-3" />
        <p className="text-sm text-[var(--text-secondary)]">Opening app login…</p>
      </div>
    );
  }

  if (restoringSession) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--background)] px-6">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--brand-emerald)] mb-3" />
        <p className="text-sm text-[var(--text-secondary)]">Restoring your session…</p>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const username = formData.username.trim();
      const password = formData.password.trim();

      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, email: username, password }),
      });
      const raw = await response.text();
      let data: {
        message?: string;
        token?: string;
        user?: { role: string; email?: string; availableProducts?: { viswam: boolean; abacus: boolean } };
      };
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        const serverDown =
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504 ||
          /ROUTER_EXTERNAL_TARGET|An error occurred/i.test(raw);
        setError(
          serverDown
            ? 'Server is temporarily unavailable. The production API backend is not reachable — try again shortly or contact your administrator.'
            : raw.slice(0, 160) || 'Login failed — invalid server response.',
        );
        return;
      }
      if (!response.ok) {
        setError(data.message || 'Login failed');
        return;
      }

      invalidateAuthSessionCache();
      invalidateDashboardBootstrapCache();

      if (data.token) setAuthToken(data.token);
      if (!data.user) {
        setError('Login failed: missing user profile');
        return;
      }

      setUser(data.user);
      localStorage.setItem('userRole', data.user.role);
      const displayId = String((data.user as { username?: string }).username || data.user.email || '');
      if (displayId) localStorage.setItem('userEmail', displayId);

      if (data.user.role === 'student') {
        void fetchDashboardBootstrap({ force: true });
      }

      redirectAfterLogin(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const loginForm = (
    <>
      {error && (
        <Alert variant="destructive" className="mb-4 border-red-200 bg-red-50">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <Label
            htmlFor="username"
            className={desktopApp ? "text-sm font-medium" : "text-sm font-medium text-[var(--text-primary)]"}
          >
            Username
          </Label>
          <div className="relative">
            <Mail
              className={
                desktopApp
                  ? "desktop-auth-icon absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 pointer-events-none"
                  : "absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)] pointer-events-none"
              }
            />
            <Input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              placeholder="Enter username"
              className="pl-10"
              required
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="password"
            className={desktopApp ? "text-sm font-medium" : "text-sm font-medium text-[var(--text-primary)]"}
          >
            Password
          </Label>
          <div className="relative">
            <Lock
              className={
                desktopApp
                  ? "desktop-auth-icon absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 pointer-events-none"
                  : "absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)] pointer-events-none"
              }
            />
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              placeholder="Enter your password"
              className="pl-10 pr-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className={
                desktopApp
                  ? "desktop-auth-icon absolute right-3 top-1/2 -translate-y-1/2 hover:opacity-80"
                  : "absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--brand-navy)]"
              }
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-sm">
          <label
            className={
              desktopApp
                ? "desktop-auth-remember flex cursor-pointer items-center gap-2"
                : "flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer"
            }
          >
            <input type="checkbox" className="rounded border-[var(--border)]" />
            Remember me
          </label>
          <button
            type="button"
            className={
              desktopApp
                ? "desktop-auth-forgot font-medium"
                : "font-medium text-[var(--brand-emerald)] hover:text-[var(--brand-emerald-hover)]"
            }
            onClick={() => setError('Please contact your school administrator to reset your password.')}
          >
            Forgot password?
          </button>
        </div>

        <Button
          type="submit"
          className={desktopApp ? "desktop-auth-submit h-11 w-full" : "w-full h-11"}
          disabled={isLoading}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Signing in…
            </>
          ) : (
            'Sign in'
          )}
        </Button>
      </form>

    </>
  );

  const loginShellProps = {
    title: 'Sign in',
    description: `Welcome to ${PRODUCT_NAME}. Sign in with your institutional credentials.`,
  };

  if (desktopApp) {
    return <AuthDesktopLayout {...loginShellProps}>{loginForm}</AuthDesktopLayout>;
  }

  return (
    <AuthSplitLayout {...loginShellProps}>
      {loginForm}
    </AuthSplitLayout>
  );
};

export default Login;
