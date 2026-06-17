import { API_BASE_URL } from '@/src/lib/api';

/** True when the device can reach the LMS API (Wi‑Fi or mobile data). */
export async function isDeviceOnline(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return true;
  } catch {
    return false;
  }
}
