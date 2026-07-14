import { API_BASE_URL } from '@/src/lib/api';

/** True when the device can reach the LMS API (Wi‑Fi or mobile data). */
export async function isDeviceOnline(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'HEAD',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.status > 0;
  } catch {
    return false;
  }
}
