import * as XLSX from 'xlsx';
import {
  getContentDownloadProxyUrl,
  getContentAuthToken,
  getPdfContentPreviewProxyUrl,
  normalizeContentFileUrl,
} from '@/lib/api-config';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { toSameOriginUploadPath } from '@/lib/media-url';

export const SPREADSHEET_PREVIEW_TABLE_CLASS = 'lms-sheet-preview-table';

export function wrapSpreadsheetPreviewHtml(tableHtml: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 12px; background: #f8fafc; }
    table { border-collapse: collapse; width: 100%; font-size: 13px; background: #fff; }
    td, th { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    tr:nth-child(even) td { background: #fafafa; }
  </style>
</head>
<body>${tableHtml}</body>
</html>`;
}

function isSpreadsheetBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const h = new Uint8Array(buffer, 0, 4);
  if (h[0] === 0x50 && h[1] === 0x4b) return true;
  if (h[0] === 0xd0 && h[1] === 0xcf && h[2] === 0x11 && h[3] === 0xe0) return true;
  return false;
}

function isCsvBuffer(buffer: ArrayBuffer): boolean {
  if (!buffer.byteLength) return false;
  const sample = new TextDecoder('utf-8', { fatal: false }).decode(
    buffer.slice(0, Math.min(buffer.byteLength, 4096)),
  );
  if (sample.includes('\0')) return false;
  return /[,;\t]/.test(sample);
}

function isJsonErrorBuffer(buffer: ArrayBuffer): boolean {
  const sample = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer.slice(0, Math.min(buffer.byteLength, 512)))
    .trim();
  return sample.startsWith('{') && sample.includes('"message"');
}

function looksLikeSpreadsheetSource(fileUrl: string, title?: string): boolean {
  const hay = `${fileUrl} ${title || ''}`.toLowerCase();
  return /\.(xls|xlsx|ods|csv)(\?|$|\s)/i.test(hay);
}

function isValidSpreadsheetBuffer(buffer: ArrayBuffer, expectSpreadsheet: boolean): boolean {
  if (isJsonErrorBuffer(buffer)) return false;
  if (isSpreadsheetBuffer(buffer) || isCsvBuffer(buffer)) return true;
  return expectSpreadsheet && buffer.byteLength > 0;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function resolveFetchUrl(url: string): string {
  if (!url.startsWith('/') || typeof window === 'undefined') return url;
  return `${window.location.origin}${url}`;
}

function spreadsheetFetchCandidates(fileUrl: string, title?: string): string[] {
  const absolute = normalizeContentFileUrl(fileUrl);
  const downloadProxy = getContentDownloadProxyUrl(fileUrl, title);
  const previewProxy = getPdfContentPreviewProxyUrl(fileUrl, title);

  const sameOrigin: string[] = [];
  const sameOriginPath = toSameOriginUploadPath(absolute);
  if (sameOriginPath.startsWith('/uploads/')) sameOrigin.push(sameOriginPath);
  if (absolute.startsWith('/uploads/') && !sameOrigin.includes(absolute)) {
    sameOrigin.push(absolute);
  }

  const remote: string[] = [downloadProxy, previewProxy].filter(Boolean);
  if (
    absolute &&
    !absolute.startsWith('/uploads/') &&
    !sameOrigin.includes(absolute) &&
    !remote.includes(absolute)
  ) {
    remote.push(absolute);
  }

  // Authenticated API proxy first — most reliable across desktop EXE, Vercel, and HTTPS.
  return [...remote, ...sameOrigin];
}

async function fetchUrlAsArrayBuffer(url: string, token: string): Promise<ArrayBuffer | null> {
  const fetchUrl = resolveFetchUrl(url);

  if (isDesktopApp() && window.viswamDesktop?.fetchBinaryFromUrl) {
    try {
      const res = await window.viswamDesktop.fetchBinaryFromUrl(fetchUrl);
      if (res.ok && res.base64) return base64ToArrayBuffer(res.base64);
    } catch {
      /* fall through to renderer fetch */
    }
  }

  const isApiProxy = /\/api\/student\/content-(download|preview)/i.test(url);
  const isStaticUpload =
    !isApiProxy &&
    (url.startsWith('/uploads/') || /^https?:\/\/[^/]+\/uploads\//i.test(fetchUrl));

  try {
    const res = await fetch(fetchUrl, {
      method: 'GET',
      credentials: isStaticUpload ? 'omit' : 'include',
      headers: !isStaticUpload && token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function fetchDocumentBytes(fileUrl: string, title?: string): Promise<ArrayBuffer> {
  const candidates = spreadsheetFetchCandidates(fileUrl, title);
  const expectSpreadsheet = looksLikeSpreadsheetSource(fileUrl, title);
  const token = getContentAuthToken();
  const seen = new Set<string>();

  for (const url of candidates) {
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const buf = await fetchUrlAsArrayBuffer(url, token);
    if (!buf) continue;
    if (isValidSpreadsheetBuffer(buf, expectSpreadsheet)) return buf;
  }

  throw new Error('SPREADSHEET_FETCH_FAILED');
}

export function spreadsheetBufferToTableHtml(buffer: ArrayBuffer): string {
  if (isJsonErrorBuffer(buffer)) {
    throw new Error('SPREADSHEET_FETCH_FAILED');
  }
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return '<p>No sheets in this file.</p>';
  }
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_html(sheet, {
    id: SPREADSHEET_PREVIEW_TABLE_CLASS,
    editable: false,
  });
}

export async function buildSpreadsheetPreviewTableHtml(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const buffer = await fetchDocumentBytes(fileUrl, title);
  return spreadsheetBufferToTableHtml(buffer);
}

export async function buildSpreadsheetPreviewHtml(fileUrl: string, title?: string): Promise<string> {
  const table = await buildSpreadsheetPreviewTableHtml(fileUrl, title);
  return wrapSpreadsheetPreviewHtml(table);
}
