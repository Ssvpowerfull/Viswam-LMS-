import { API_BASE_URL, getToken } from '@/src/lib/api';

export async function saFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T; message?: string }> {
  const token = await getToken();
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const res = await fetch(url, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers as Record<string, string>),
    },
  });

  const json = await res.json().catch(() => ({}));
  const payload = json as {
    data?: T;
    message?: string;
    code?: string;
    duplicateField?: string;
    duplicateValue?: string;
  };
  return {
    ok: res.ok,
    status: res.status,
    data: (payload.data ?? json) as T,
    message: payload.message || (json as { message?: string }).message,
    code: payload.code || (json as { code?: string }).code,
    duplicateField: payload.duplicateField,
    duplicateValue:
      payload.duplicateValue != null ? String(payload.duplicateValue) : undefined,
  };
}
