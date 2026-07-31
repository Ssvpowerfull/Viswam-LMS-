import {
  API_BASE_URL,
  fetchWithTimeout,
  getToken,
  respondToAuthFailure,
} from '@/src/lib/api';
import { isPrivateLanHost } from '@/src/lib/dev-host';

export async function saFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<{
  ok: boolean;
  status: number;
  data: T;
  message?: string;
  code?: string;
  duplicateField?: string;
  duplicateValue?: string;
}> {
  const token = await getToken();
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const run = async (authToken: string | null) => {
    const res = await fetchWithTimeout(url, {
      ...options,
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(options.headers as Record<string, string>),
      },
    });
    const json = await res.json().catch(() => ({}));
    return { res, json };
  };

  try {
    let { res, json } = await run(token);
    const payload = json as {
      data?: T;
      message?: string;
      code?: string;
      duplicateField?: string;
      duplicateValue?: string;
    };

    if (res.status === 401 && token) {
      const action = await respondToAuthFailure(res.status, json, false, url);
      if (action === 'superseded') {
        return {
          ok: false,
          status: 401,
          data: {} as T,
          message: payload.message,
          code: 'SESSION_SUPERSEDED',
        };
      }
      if (action === 'refresh-and-retry') {
        const nextToken = await getToken();
        ({ res, json } = await run(nextToken));
      }
    }

    const out = json as {
      data?: T;
      message?: string;
      code?: string;
      duplicateField?: string;
      duplicateValue?: string;
    };

    return {
      ok: res.ok,
      status: res.status,
      data: (out.data ?? json) as T,
      message: out.message || (json as { message?: string }).message,
      code: out.code || (json as { code?: string }).code,
      duplicateField: out.duplicateField,
      duplicateValue:
        out.duplicateValue != null ? String(out.duplicateValue) : undefined,
    };
  } catch (err) {
    const base = err instanceof Error ? err.message : 'Network request failed';
    const aborted =
      (err instanceof Error && err.name === 'AbortError') ||
      /aborted|abort/i.test(base);
    let isLocal = false;
    try {
      isLocal = isPrivateLanHost(new URL(API_BASE_URL).hostname);
    } catch {
      isLocal =
        API_BASE_URL.includes('localhost') ||
        API_BASE_URL.includes('127.0.0.1') ||
        /192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\./.test(API_BASE_URL);
    }
    const hint = isLocal
      ? `\n\nCannot reach ${API_BASE_URL}. Ensure the backend is running (cd backend && npm start), phone and PC are on the same Wi‑Fi, and Windows Firewall allows port 5000.`
      : `\n\nCannot reach ${API_BASE_URL}. Check your internet connection or try again later.`;
    return {
      ok: false,
      status: 0,
      data: {} as T,
      message: `${aborted ? 'Request timed out' : base || 'Network request failed'}${hint}`,
    };
  }
}
