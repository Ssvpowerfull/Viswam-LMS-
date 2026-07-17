import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import {
  API_BASE_URL,
  fetchWithTimeout,
  getToken,
  respondToAuthFailure,
} from '@/src/lib/api';

const OUR_HOSTS = new Set(['68.183.90.4', '206.189.179.75', 'localhost', '127.0.0.1']);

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

/** LMS `/uploads/...` files are served as public static assets on the API host. */
function isLmsUploadPdfUrl(fileUrl: string): boolean {
  const raw = fileUrl.trim();
  if (!raw) return false;
  if (raw.startsWith('/uploads/')) return true;
  try {
    const pathname = new URL(resolveMediaUrl(raw)).pathname;
    return pathname.includes('/uploads/');
  } catch {
    return raw.includes('/uploads/');
  }
}

function pdfPreviewError(status: number, json?: unknown): Error {
  const message = (json as { message?: string } | undefined)?.message?.trim();
  const code = (json as { code?: string } | undefined)?.code;
  if (status === 401) {
    if (code === 'SESSION_SUPERSEDED') {
      return new Error(
        message ||
          'Your session ended because this account signed in on another device or browser. Please log in again.',
      );
    }
    return new Error(message || 'Your session expired. Please log in again and try opening this file.');
  }
  if (status === 403) {
    return new Error(message || 'You do not have permission to preview this file.');
  }
  if (status === 404) {
    return new Error(
      message ||
        'This file was not found on the server. Re-upload it in Content Studio or ask your administrator.',
    );
  }
  return new Error(message || `PDF preview failed (HTTP ${status})`);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return globalThis.btoa(binary);
}

async function downloadAuthenticatedPdfAsDataUrl(
  buildDownloadUrl: () => Promise<string>,
  retried = false,
): Promise<string> {
  const downloadUrl = (await buildDownloadUrl()).split('#')[0];
  if (!downloadUrl) {
    throw new Error('Could not build PDF preview URL');
  }

  const token = await getToken();
  const res = await fetchWithTimeout(downloadUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (res.ok) {
    const buffer = await res.arrayBuffer();
    return `data:application/pdf;base64,${arrayBufferToBase64(buffer)}`;
  }

  const json = await res.json().catch(() => ({}));
  const authResult = await respondToAuthFailure(res.status, json, retried, downloadUrl);
  if (authResult === 'superseded') {
    throw pdfPreviewError(res.status, json);
  }
  if (authResult === 'refresh-and-retry') {
    return downloadAuthenticatedPdfAsDataUrl(buildDownloadUrl, true);
  }
  throw pdfPreviewError(res.status, json);
}

async function downloadPdfToDataUrl(
  downloadUrl: string,
  headers?: Record<string, string>,
): Promise<string> {
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) {
    throw new Error('Device storage unavailable for PDF preview');
  }

  const dest = `${cacheDir}lms-pdf-preview-${Date.now()}.pdf`;
  const { status, uri } = await FileSystem.downloadAsync(downloadUrl, dest, { headers });
  if (status < 200 || status >= 300) {
    throw pdfPreviewError(status);
  }
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  return `data:application/pdf;base64,${base64}`;
}

/**
 * Fetch PDF bytes via authenticated proxy and return a data URL for pdf.js in WebView.
 * Direct proxy URLs often fail inside RN WebView (CORS / credentialed fetch).
 */
export async function fetchPdfPreviewAsDataUrl(fileUrl: string, title?: string): Promise<string> {
  const trimmed = fileUrl.trim();
  if (trimmed.startsWith('data:application/pdf')) return trimmed;

  const directUrl = resolveMediaUrl(trimmed);
  const proxyUrl = (await getPdfContentPreviewProxyUrl(fileUrl, title)).split('#')[0];
  if (!proxyUrl && !directUrl) return '';

  if (Platform.OS === 'web') {
    return appendPdfViewerHash(proxyUrl || directUrl);
  }

  // Uploaded PDFs on our API — fetch directly (public static); avoids proxy 500s.
  if (isLmsUploadPdfUrl(trimmed) && directUrl) {
    try {
      return await downloadPdfToDataUrl(directUrl);
    } catch (directErr) {
      if (directErr instanceof Error && directErr.message.includes('session ended')) {
        throw directErr;
      }
      /* fall through to authenticated proxy */
    }
  }

  if (!proxyUrl) {
    if (directUrl) {
      return downloadAuthenticatedPdfAsDataUrl(async () => directUrl);
    }
    return '';
  }

  try {
    return await downloadAuthenticatedPdfAsDataUrl(() => getPdfContentPreviewProxyUrl(fileUrl, title));
  } catch (proxyErr) {
    if (directUrl && directUrl !== proxyUrl) {
      try {
        return await downloadPdfToDataUrl(directUrl);
      } catch {
        /* use proxy error below */
      }
    }
    if (Platform.OS === 'web') {
      return appendPdfViewerHash(proxyUrl);
    }
    throw proxyErr instanceof Error ? proxyErr : new Error('Could not load PDF preview');
  }
}

/**
 * In-app PDF URL for WebView — authenticated fetch → base64 on native; proxy on web.
 */
export async function resolvePdfPreviewUrl(fileUrl: string, title?: string): Promise<string> {
  return fetchPdfPreviewAsDataUrl(fileUrl, title);
}

function downloadFilename(title: string, fileUrl: string): string {
  const safeTitle = title?.trim() || 'document';
  try {
    const pathOnly = fileUrl.startsWith('http')
      ? new URL(fileUrl).pathname
      : fileUrl.split('?')[0] || '';
    const ext = pathOnly.match(/\.[a-z0-9]+$/i)?.[0] || '';
    if (ext && safeTitle.toLowerCase().endsWith(ext.toLowerCase())) return safeTitle;
    if (ext) return `${safeTitle}${ext}`;
  } catch {
    /* ignore */
  }
  if (/\.pdf(\?|$)/i.test(fileUrl)) {
    return safeTitle.toLowerCase().endsWith('.pdf') ? safeTitle : `${safeTitle}.pdf`;
  }
  const sheetExt = fileUrl.match(/\.(xlsx|xls|ods|csv)(\?|$)/i);
  if (sheetExt) {
    const ext = `.${sheetExt[1].toLowerCase()}`;
    return safeTitle.toLowerCase().endsWith(ext) ? safeTitle : `${safeTitle}${ext}`;
  }
  return safeTitle;
}

/** Authenticated download/open link for PDFs (works for admin, teacher, student tokens). */
export async function getPdfContentDownloadProxyUrl(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const raw = fileUrl?.trim() || '';
  if (!raw) return '';
  const absolute =
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : resolveMediaUrl(raw);
  const token = await getToken();
  const filename = downloadFilename(title || 'document', absolute);
  const q = new URLSearchParams({ url: absolute, filename });
  if (token) q.set('token', token);
  return `${API_BASE_URL}/api/student/content-download?${q.toString()}`;
}

/** Open in system browser (parity with web “Open in new tab”). */
export function getPdfOpenUrl(fileUrl: string): string {
  return resolveMediaUrl(fileUrl);
}

function isBunnyCdnDownloadUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith('.b-cdn.net') || host === 'cdn.viswam.com';
  } catch {
    return false;
  }
}

/** Backend authenticated OTT file stream — use with Bearer token, not content-download proxy. */
function isAuthenticatedOttServePath(url: string): boolean {
  const raw = String(url || '').trim();
  if (!raw) return false;
  return /\/api\/(student|teacher|admin)\/ott\/downloads\/serve\//i.test(raw);
}

/** Authenticated LMS proxy for OTT video downloads (admin + student mobile). */
export async function getOttContentDownloadProxyUrl(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const raw = fileUrl?.trim() || '';
  if (!raw) return '';

  // Serve endpoint from /ott/downloads/request — same as desktop normalizeOttDownloadUrl.
  if (isAuthenticatedOttServePath(raw)) {
    return resolveMediaUrl(raw);
  }

  const absolute =
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : resolveMediaUrl(raw);

  if (isAuthenticatedOttServePath(absolute)) {
    return absolute;
  }

  if (isBunnyCdnDownloadUrl(absolute)) {
    return absolute;
  }
  const token = await getToken();
  const q = new URLSearchParams({
    url: absolute,
    filename: title || 'video.mp4',
  });
  if (token) q.set('token', token);
  return `${API_BASE_URL}/api/student/content-download?${q.toString()}`;
}

export function isBunnyStreamEmbedUrl(url: string): boolean {
  return /iframe\.mediadelivery\.net/i.test(url?.trim() || '');
}

function isLocalDeviceVideoUri(uri: string): boolean {
  return /^(file|content|ph|assets-library):/i.test(uri.trim());
}

function isDirectUploadPlaybackUrl(fileUrl: string, absolute: string): boolean {
  const raw = fileUrl.trim();
  return (
    raw.startsWith('/uploads/') ||
    absolute.includes('/uploads/content/') ||
    absolute.includes('/uploads/files/')
  );
}

/** Local pick URI right after upload, else direct upload URL or JWT proxy for in-app playback. */
export async function resolveMobileVideoPlaybackUrl(
  fileUrl: string,
  title?: string,
  localUri?: string | null,
): Promise<string> {
  const local = localUri?.trim();
  if (local && isLocalDeviceVideoUri(local)) {
    return local;
  }
  const stored = fileUrl?.trim();
  if (!stored) return local || '';

  const absolute = resolveMediaUrl(stored);
  if (isDirectUploadPlaybackUrl(stored, absolute)) {
    return absolute;
  }
  if (isBunnyCdnDownloadUrl(absolute)) {
    return absolute;
  }

  const proxy = await getOttContentDownloadProxyUrl(stored, title);
  return proxy || absolute;
}
