import { API_BASE_URL } from '@/src/lib/api';
import { getToken } from '@/src/lib/api';

const OUR_HOSTS = new Set(['206.189.179.75', 'localhost', '127.0.0.1']);

const OTT_VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv)$/i;

/** Shared OTT video origin (production) — local Expo can play prod-uploaded videos. */
const OTT_VIDEO_PUBLIC_BASE = (
  process.env.EXPO_PUBLIC_OTT_VIDEO_PUBLIC_BASE_URL || ''
).replace(/\/$/, '');

function isOttVideoUploadPath(fileUrl: string): boolean {
  const raw = fileUrl?.trim() || '';
  if (!raw.includes('/uploads/content/')) return false;
  const pathOnly = raw.startsWith('http') ? (() => { try { return new URL(raw).pathname; } catch { return raw; } })() : raw;
  return OTT_VIDEO_EXT.test(pathOnly);
}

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
  if (OTT_VIDEO_PUBLIC_BASE && isOttVideoUploadPath(raw)) {
    return `${OTT_VIDEO_PUBLIC_BASE}${raw.startsWith('/') ? raw : `/${raw}`}`;
  }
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

function appendPdfViewerHash(src: string): string {
  if (!src) return '';
  if (src.includes('#')) return src;
  return `${src}#toolbar=0&navpanes=0`;
}

/**
 * In-app PDF URL for WebView — always use authenticated content-preview proxy
 * (direct /uploads links often trigger download on Android instead of inline view).
 */
export async function resolvePdfPreviewUrl(fileUrl: string, title?: string): Promise<string> {
  const proxy = await getPdfContentPreviewProxyUrl(fileUrl, title);
  return appendPdfViewerHash(proxy);
}

/** Open in system browser (parity with web “Open in new tab”). */
export function getPdfOpenUrl(fileUrl: string): string {
  return resolveMediaUrl(fileUrl);
}

/** Authenticated LMS proxy for OTT video downloads (admin + student mobile). */
export async function getOttContentDownloadProxyUrl(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const raw = fileUrl?.trim() || '';
  if (!raw) return '';
  const absolute =
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : resolveMediaUrl(raw);
  const token = await getToken();
  const q = new URLSearchParams({
    url: absolute,
    filename: title || 'video.mp4',
  });
  if (token) q.set('token', token);
  return `${API_BASE_URL}/api/student/content-download?${q.toString()}`;
}
