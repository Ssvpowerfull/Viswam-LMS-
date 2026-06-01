import {
  AbacusStudentBlob,
  AuthUser,
  UserRole,
  setAbacusStudentBlob,
  setProductLine,
  setStoredUser,
  setToken,
} from './api';
import { ABACUS_API_BASE_URL } from './abacus/config';

export { ABACUS_API_BASE_URL };

export function isAbacusEmail(email: string): boolean {
  return /@abacus\.com$/i.test(String(email || '').trim());
}

export async function abacusLogin(email: string, password: string) {
  if (!ABACUS_API_BASE_URL) {
    throw new Error('Abacus API URL is not configured (EXPO_PUBLIC_ABACUS_API_URL)');
  }
  const res = await fetch(`${ABACUS_API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Login failed');
  }
  return data as { success: boolean; token: string; user: Record<string, string> };
}

export async function persistAbacusLogin(data: {
  token: string;
  user: Record<string, unknown>;
}): Promise<{ user: AuthUser }> {
  const raw = data.user as Record<string, string>;
  const role = (raw.role as UserRole) || 'student';

  await setToken(data.token);
  await setProductLine('ABACUS');

  const userRecord: AuthUser = {
    id: raw.id,
    _id: raw.id,
    email: raw.email,
    fullName: raw.fullName,
    role,
    productLine: 'ABACUS',
    category: raw.category,
    level: raw.level,
    className: raw.className,
  };
  await setStoredUser(userRecord);

  const studentBlob: AbacusStudentBlob = {
    id: String(raw.id),
    username: (raw.email || '').split('@')[0] || '',
    name: raw.fullName || '',
    email: raw.email || '',
    category: raw.category || '',
    level: raw.level || '',
    rank: 1,
    role,
  };
  await setAbacusStudentBlob(studentBlob);

  return { user: userRecord };
}
