import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'wouter';
import { Loader2 } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api-config';
import { clearAbacusPortalStorage } from '@/lib/abacus-auth';
import { setAuthToken, setUser, getAuthToken } from '@/lib/auth-utils';
import { clearStoredProductChoice, resolvePostLoginPath, enterAbacusPortal, enterViswamPortal } from '@/lib/product-access';
import { invalidateAuthSessionCache } from '@/lib/auth-session';
import { invalidateDashboardBootstrapCache, fetchDashboardBootstrap } from '@/lib/dashboard-bootstrap';
import { restorePersistedSession } from '@/lib/session-restore';
import { AuthSplitLayout } from '@/components/layout/AuthSplitLayout';
import { AuthDesktopLayout } from '@/components/layout/AuthDesktopLayout';
import { AuthLoginForm } from '@/components/auth/AuthLoginForm';
import { usePageTitle } from '@/hooks/use-page-title';
import { PRODUCT_NAME } from '@/lib/brand';
import { isViswamNativeShell } from '@/lib/native-shell';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { applyDesktopAppShellClass } from '@/lib/desktop-app-shell';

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

  useEffect(() => {
    applyDesktopAppShellClass();
  }, []);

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
      <div className="vd-auth-shell vd-auth-shell--desktop">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--m-accent, #b8973a)' }} />
          <p className="text-sm" style={{ color: 'var(--m-text-muted, #6b7280)' }}>Opening app login…</p>
        </div>
      </div>
    );
  }

  if (restoringSession) {
    return (
      <div className="vd-auth-shell vd-auth-shell--desktop">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--m-accent, #b8973a)' }} />
          <p className="text-sm" style={{ color: 'var(--m-text-muted, #6b7280)' }}>Restoring your session…</p>
        </div>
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
      applyDesktopAppShellClass();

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
    <AuthLoginForm
      formData={formData}
      onChange={setFormData}
      showPassword={showPassword}
      onTogglePassword={() => setShowPassword((v) => !v)}
      isLoading={isLoading}
      error={error}
      onSubmit={handleSubmit}
      onForgotPassword={() =>
        setError('Please contact your school administrator to reset your password.')
      }
    />
  );

  const loginShellProps = {
    title: 'Welcome back',
    description: `Sign in to ${PRODUCT_NAME} with your institutional credentials.`,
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
