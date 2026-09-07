import {
  AbacusStudentBlob,
  AuthUser,
  UserRole,
  clearAbacusSession,
  clearStoredUser,
  clearToken,
  setAbacusStudentBlob,
  setProductLine,
  setStoredUser,
  setToken,
} from './api';
import { ABACUS_API_BASE_URL } from './api';

export { ABACUS_API_BASE_URL };

const ABACUS_STUDENT_LOGIN = /abs\d{5}$/i;
const ABACUS_TEACHER_LOGIN = /abstech\d{3}$/i;

export function normalizeAbacusLoginId(login: string): string {
  const t = String(login || '').trim().toLowerCase();
  if (!t) return '';
  const at = t.indexOf('@');
  if (at < 0) return t;
  const local = t.slice(0, at);
  const domain = t.slice(at + 1);
  if (domain === 'abacus.com') return local;
  return t;
}

export function isValidOptionalAbacusLogin(raw: string): boolean {
  const id = normalizeAbacusLoginId(raw);
  return id.length === 0 || /^[a-z0-9]{4,40}$/.test(id);
}

export function isAbacusLogin(login: string): boolean {
  const raw = String(login || '').trim();
  if (!raw) return false;
  if (raw.includes('@') && !/@abacus\.com$/i.test(raw)) return false;
  const bare = normalizeAbacusLoginId(raw).replace(/[^a-z0-9]/gi, '');
  return ABACUS_STUDENT_LOGIN.test(bare) || ABACUS_TEACHER_LOGIN.test(bare);
}

/** Generated Abacus usernames or legacy @abacus.com - try Abacus API before LMS. */
export function shouldPreferAbacusLogin(login: string): boolean {
  const raw = String(login || '').trim();
  if (/@abacus\.com$/i.test(raw)) return true;
  return isAbacusLogin(login);
}

/** After LMS rejects login, try Abacus for bare usernames (incl. legacy @abacus.com). */
export function shouldTryAbacusAfterLmsFailure(login: string): boolean {
  const raw = String(login || '').trim();
  if (!raw) return false;
  if (raw.includes('@') && !/@abacus\.com$/i.test(raw)) return false;
  return true;
}

export function isAbacusEmail(email: string): boolean {
  return isAbacusLogin(email);
}

export async function abacusLogin(loginId: string, password: string) {
  if (!ABACUS_API_BASE_URL) {
    throw new Error('API URL is not configured (EXPO_PUBLIC_API_URL)');
  }
  const id = normalizeAbacusLoginId(loginId);
  const pwd = String(password || '').trim();
  if (!id || !pwd) {
    throw new Error('Username and password are required');
  }
  const res = await fetch(`${ABACUS_API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: id, email: id, password: pwd }),
  }).catch((err) => {
    const msg = err instanceof Error ? err.message : 'Network request failed';
    throw new Error(
      `${msg}. Cannot reach ${ABACUS_API_BASE_URL} - ensure backend is running on your PC, then reload the app.`,
    );
  });
  const data = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    token?: string;
    user?: Record<string, string>;
  };
  if (!res.ok) {
    const msg = data.message || 'Login failed';
    if (msg.includes('Invalid username or password')) {
      throw new Error(
        'Invalid username or password. Use the exact username from Abacus Management and the password set when the account was created.',
      );
    }
    throw new Error(msg);
  }
  return data as { success: boolean; token: string; user: Record<string, string> };
}

export async function persistAbacusLogin(data: {
  token: string;
  user: Record<string, unknown>;
}): Promise<{ user: AuthUser }> {
  const raw = data.user as Record<string, string>;
  const role = (raw.role as UserRole) || 'student';

  const user: AuthUser = {
    id: raw.id,
    email: normalizeAbacusLoginId(raw.email || ''),
    fullName: raw.fullName,
    role,
    productLine: 'ABACUS',
    category: raw.category,
    level: raw.level,
    className: raw.className,
  };

  await setToken(data.token);
  await setStoredUser(user);
  await setProductLine('ABACUS');

  if (role === 'student') {
    const blob: AbacusStudentBlob = {
      id: raw.id,
      username: raw.username || normalizeAbacusLoginId(raw.email || ''),
      name: raw.fullName,
      email: normalizeAbacusLoginId(raw.email || ''),
      category: raw.category,
      level: raw.level,
      rank: Number(raw.rank) || 1,
      role: 'student',
    };
    await setAbacusStudentBlob(blob);
  }

  return { user };
}

export function isAbacusAuthErrorMessage(message?: string): boolean {
  const m = String(message || '').toLowerCase();
  return (
    m.includes('invalid token') ||
    m.includes('no token provided') ||
    m.includes('access denied')
  );
}

import { invalidateAbacusPortalProfileCache } from '@/src/lib/abacus/portal';

/** Clear stored credentials after Abacus API rejects the JWT. */
export async function clearAbacusAuthSession(): Promise<void> {
  try {
    const { stopModuleUsageTracking } = await import('@/src/lib/module-usage-lifecycle');
    await stopModuleUsageTracking('logout');
  } catch {
    /* tracking must never block sign-out */
  }
  invalidateAbacusPortalProfileCache();
  await clearToken();
  await clearStoredUser();
  await clearAbacusSession();
}
