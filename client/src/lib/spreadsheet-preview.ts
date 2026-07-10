import * as XLSX from 'xlsx';
import {
  getContentDownloadProxyUrl,
  getPdfContentPreviewProxyUrl,
  mustProxyPdfOnClient,
  normalizeContentFileUrl,
} from '@/lib/api-config';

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
  // XLSX / ODS (zip): PK..
  if (h[0] === 0x50 && h[1] === 0x4b) return true;
  // XLS (OLE): D0 CF 11 E0
  if (h[0] === 0xd0 && h[1] === 0xcf && h[2] === 0x11 && h[3] === 0xe0) return true;
  return false;
}

function isCsvBuffer(buffer: ArrayBuffer): boolean {
  if (!buffer.byteLength) return false;
  const sample = new TextDecoder('utf-8', { fatal: false }).decode(buffer.slice(0, Math.min(buffer.byteLength, 4096)));
  if (sample.includes('\0')) return false;
  return /[,;\t]/.test(sample);
}

/** Same multi-URL fetch strategy as PDF preview (direct /uploads, then API proxies). */
async function fetchDocumentBytes(fileUrl: string, title?: string): Promise<ArrayBuffer> {
  const absolute = normalizeContentFileUrl(fileUrl);
  const downloadProxy = getContentDownloadProxyUrl(fileUrl, title);
  const previewProxy = getPdfContentPreviewProxyUrl(fileUrl, title);
  const sameOriginUploads = absolute.startsWith('/uploads/');
  const candidates = (
    mustProxyPdfOnClient(fileUrl) || !sameOriginUploads
      ? [downloadProxy, previewProxy, absolute]
      : [absolute, downloadProxy, previewProxy]
  ).filter(Boolean);

  const seen = new Set<string>();
  const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') || '' : '';

  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);

    const isApiProxy = /\/api\/student\/content-(download|preview)/i.test(url);
    const isStaticUpload =
      !isApiProxy &&
      (/^https?:\/\/[^/]+\/uploads\//i.test(url) || url.startsWith('/uploads/'));

    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: isStaticUpload ? 'omit' : 'include',
        headers: !isStaticUpload && token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (isSpreadsheetBuffer(buf) || isCsvBuffer(buf)) return buf;
    } catch {
      /* try next URL */
    }
  }

  throw new Error('SPREADSHEET_FETCH_FAILED');
}

export async function buildSpreadsheetPreviewHtml(fileUrl: string, title?: string): Promise<string> {
  const buffer = await fetchDocumentBytes(fileUrl, title);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return wrapSpreadsheetPreviewHtml('<p>No sheets in this file.</p>');
  }
  const sheet = workbook.Sheets[sheetName];
  const table = XLSX.utils.sheet_to_html(sheet, { id: 'sheet-preview', editable: false });
  return wrapSpreadsheetPreviewHtml(table);
}
