import { ABACUS_API_BASE_URL } from '@/src/lib/api';
import { getToken } from '@/src/lib/api';

export type AbacusFetchResult<T> = {
  ok: boolean;
  status: number;
  data: T;
  message?: string;
};

export async function abacusFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<AbacusFetchResult<T>> {
  if (!ABACUS_API_BASE_URL) {
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message: 'API URL is not configured (EXPO_PUBLIC_API_URL)',
    };
  }

  const token = await getToken();
  const isFormData = options.body instanceof FormData;
  const url = `${ABACUS_API_BASE_URL}/api${path.startsWith('/') ? path : `/${path}`}`;

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers as Record<string, string>),
      },
    });
  } catch (err) {
    const hint =
      err instanceof TypeError
        ? ` Cannot reach ${ABACUS_API_BASE_URL}. On Expo Go, set EXPO_PUBLIC_API_URL in mobile/.env to your PC LAN IP (ipconfig), then run: npx expo start -c`
        : '';
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message: `${err instanceof Error ? err.message : 'Network request failed'}.${hint}`,
    };
  }

  const json = await res.json().catch(() => ({}));
  const payload = json as { success?: boolean; data?: T; message?: string };

  return {
    ok: res.ok && payload.success !== false,
    status: res.status,
    data: (payload.data ?? json) as T,
    message: payload.message || (json as { message?: string }).message,
  };
}

export async function abacusFetchData<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await abacusFetch<T>(path, options);
  if (!res.ok) {
    throw new Error(res.message || `Abacus API error (${res.status})`);
  }
  return res.data;
}
