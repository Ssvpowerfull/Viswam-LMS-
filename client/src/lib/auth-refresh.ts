import { API_BASE_URL } from '@/lib/api-config';
import { getAuthToken, setAuthToken } from '@/lib/auth-utils';

let refreshInFlight: Promise<boolean> | null = null;

type RefreshBody = {
  success?: boolean;
  token?: string;
  code?: string;
  message?: string;
};

/** Renew JWT while staying signed in (matches mobile `refreshAuthToken`). */
export async function refreshAuthToken(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (refreshInFlight) return refreshInFlight;

  const token = getAuthToken();
  if (!token) return false;

  refreshInFlight = (async () => {
    const tokenAtStart = token;
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenAtStart}` },
      });
      const json = (await res.json().catch(() => ({}))) as RefreshBody;

      if (res.ok && json.token) {
        setAuthToken(json.token);
        return true;
      }

      return false;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}
