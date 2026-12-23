import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { API_BASE_URL } from '@/lib/api-config';
import { setAuthToken, setUser } from '@/lib/auth-utils';
import { APP_DISPLAY_NAME, PRODUCT_TAGLINE } from '@/lib/brand';
import { ViswamLogo } from '@/components/brand/ViswamLogo';
import { TvFocusable } from '../components/TvFocusable';
import { useTvFocus } from '../hooks/useTvFocus';
import { detectTvPlatform } from '../platform';

export default function TvLogin() {
  const [, setLocation] = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { containerRef, focusFirst } = useTvFocus();

  useEffect(() => {
    document.documentElement.classList.add('skillhour-tv');
    const token = localStorage.getItem('authToken');
    if (token) {
      setLocation('/tv/home');
      return;
    }
    focusFirst();
  }, [focusFirst, setLocation]);

  const onSubmit = async () => {
    setError('');
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password, receiver: true }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(json.message || 'Login failed');
        return;
      }
      const token = json.token || json.data?.token;
      const user = json.user || json.data?.user;
      if (!token || !user) {
        setError('Invalid login response');
        return;
      }
      const role = user.role as string;
      if (!['student', 'teacher', 'admin'].includes(role)) {
        setError('TV app supports student, teacher, and school admin accounts only.');
        return;
      }
      setAuthToken(token);
      setUser(user);
      setLocation('/tv/home');
    } catch {
      setError('Network error. Check TV internet connection.');
    } finally {
      setLoading(false);
    }
  };

  const platform = detectTvPlatform();

  return (
    <div ref={containerRef} className="tv-login min-h-screen bg-[#0B1F3A] flex items-center justify-center px-12 py-10">
      <div className="w-full max-w-xl">
        <ViswamLogo variant="light" size="lg" />
        <p className="mt-4 text-white/70 text-lg">{APP_DISPLAY_NAME}</p>
        <p className="mt-1 text-emerald-300/90 text-base">{PRODUCT_TAGLINE}</p>
        <p className="mt-6 text-white/50 text-sm">Platform: {platform}</p>

        <div className="mt-10 space-y-5">
          <label className="block">
            <span className="text-sm text-white/70 mb-2 block">Username</span>
            <input
              data-tv-focusable="true"
              className="tv-input w-full rounded-xl bg-white/10 border border-white/20 px-5 py-4 text-lg text-white outline-none focus:border-emerald-400"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
          </label>
          <label className="block">
            <span className="text-sm text-white/70 mb-2 block">Password</span>
            <input
              data-tv-focusable="true"
              type="password"
              className="tv-input w-full rounded-xl bg-white/10 border border-white/20 px-5 py-4 text-lg text-white outline-none focus:border-emerald-400"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          {error ? <p className="text-red-300 text-sm">{error}</p> : null}
          <TvFocusable
            className="w-full py-4 bg-emerald-500 text-[#0B1F3A] font-semibold text-lg disabled:opacity-50"
            disabled={loading}
            onClick={onSubmit}
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </TvFocusable>
        </div>
      </div>
    </div>
  );
}
