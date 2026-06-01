import { API_BASE_URL } from '@/src/lib/api-config';
import { getToken } from '@/src/lib/api';

const OUR_HOSTS = new Set(['206.189.179.75', 'localhost', '127.0.0.1']);

export function isOurBackendMediaUrl(url: string): boolean {
  if (!url?.trim()) return false;
  if (url.startsWith('/uploads/')) return true;
  try {
    const apiHost = new URL(API_BASE_URL).hostname;
    const host = new URL(url).hostname;
    return host === apiHost || OUR_HOSTS.has(host);
  } catch {
    return false;
  }
}

/** Resolve stored paths and relative /uploads to the LMS API origin. */
export function resolveMediaUrl(fileUrl: string): string {
  if (!fileUrl?.trim()) return '';
  const raw = fileUrl.trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return raw.startsWith('/') ? `${API_BASE_URL}${raw}` : `${API_BASE_URL}/${raw}`;
}

export function toAbsoluteMediaUrlForProxy(fileUrl: string): string {
  return resolveMediaUrl(fileUrl);
}

/** JWT query proxy (parity with web `getPdfContentPreviewProxyUrl`). */
export async function getPdfContentPreviewProxyUrl(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const absolute = toAbsoluteMediaUrlForProxy(fileUrl);
  if (!absolute) return '';
  const token = await getToken();
  const q = new URLSearchParams({
    url: absolute,
    filename: title || 'preview.pdf',
  });
  if (token) q.set('token', token);
  return `${API_BASE_URL}/api/student/content-preview?${q.toString()}`;
}

/**
 * URL for in-app PDF WebView.
 * Native apps can load http:// DO /uploads directly; use proxy for external PDFs only.
 */
export async function resolvePdfPreviewUrl(fileUrl: string, title?: string): Promise<string> {
  const direct = resolveMediaUrl(fileUrl);
  if (!direct) return '';
  if (isOurBackendMediaUrl(direct) && /\/uploads\//i.test(direct)) {
    return direct;
  }
  if (isOurBackendMediaUrl(direct) && /\.pdf(\?|$)/i.test(direct)) {
    return direct;
  }
  return getPdfContentPreviewProxyUrl(fileUrl, title);
}

/** Open in system browser (parity with web “Open in new tab”). */
export function getPdfOpenUrl(fileUrl: string): string {
  return resolveMediaUrl(fileUrl);
}
