import * as FileSystem from 'expo-file-system/legacy';
import { getToken } from '@/src/lib/api';
import {
  getPdfContentDownloadProxyUrl,
  getPdfContentPreviewProxyUrl,
  resolveMediaUrl,
} from '@/src/lib/media-url';

type XlsxModule = typeof import('xlsx');

let xlsxModulePromise: Promise<XlsxModule> | null = null;

function loadXlsx(): Promise<XlsxModule> {
  if (!xlsxModulePromise) {
    xlsxModulePromise = import('xlsx');
  }
  return xlsxModulePromise;
}

export function isSpreadsheetDocumentUrl(url?: string): boolean {
  return /\.(xls|xlsx|ods|csv)(\?|$)/i.test(String(url || '').trim());
}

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

async function downloadToArrayBuffer(
  downloadUrl: string,
  headers?: Record<string, string>,
): Promise<ArrayBuffer> {
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) throw new Error('Device storage unavailable');

  const dest = `${cacheDir}sheet-preview-${Date.now()}.bin`;
  const { status } = await FileSystem.downloadAsync(downloadUrl, dest, { headers });
  if (status < 200 || status >= 300) {
    throw new Error(`Download failed (${status})`);
  }

  const base64 = await FileSystem.readAsStringAsync(dest, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => undefined);

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function spreadsheetFetchCandidates(fileUrl: string, title?: string): Promise<string[]> {
  const direct = resolveMediaUrl(fileUrl);
  const downloadProxy = await getPdfContentDownloadProxyUrl(fileUrl, title);
  const previewProxy = await getPdfContentPreviewProxyUrl(fileUrl, title);

  const remote = [downloadProxy, previewProxy].filter(Boolean);
  const local = direct ? [direct] : [];

  return [...remote, ...local];
}

function isValidSpreadsheetBuffer(buffer: ArrayBuffer, expectSpreadsheet: boolean): boolean {
  if (isJsonErrorBuffer(buffer)) return false;
  if (isSpreadsheetBuffer(buffer) || isCsvBuffer(buffer)) return true;
  return expectSpreadsheet && buffer.byteLength > 0;
}

async function fetchSpreadsheetBytes(fileUrl: string, title?: string): Promise<ArrayBuffer> {
  const candidates = await spreadsheetFetchCandidates(fileUrl, title);
  const expectSpreadsheet = looksLikeSpreadsheetSource(fileUrl, title);
  const token = await getToken();
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : undefined;
  const seen = new Set<string>();

  for (const url of candidates) {
    if (!url || seen.has(url)) continue;
    seen.add(url);

    try {
      const buf = await downloadToArrayBuffer(url, authHeaders);
      if (isValidSpreadsheetBuffer(buf, expectSpreadsheet)) return buf;
    } catch {
      /* try next */
    }
  }

  throw new Error('SPREADSHEET_FETCH_FAILED');
}

async function spreadsheetBufferToRows(buffer: ArrayBuffer): Promise<string[][]> {
  if (isJsonErrorBuffer(buffer)) {
    throw new Error('SPREADSHEET_FETCH_FAILED');
  }
  const XLSX = await loadXlsx();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: false,
    defval: '',
  }) as unknown[][];
  return rows.map((row) => row.map((cell) => String(cell ?? '')));
}

export async function fetchSpreadsheetTableRows(
  fileUrl: string,
  title?: string,
): Promise<string[][]> {
  const buffer = await fetchSpreadsheetBytes(fileUrl, title);
  return spreadsheetBufferToRows(buffer);
}

export async function fetchSpreadsheetPreviewHtml(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const buffer = await fetchSpreadsheetBytes(fileUrl, title);
  const XLSX = await loadXlsx();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return wrapSpreadsheetPreviewHtml('<p>No sheets in this file.</p>');
  }
  const sheet = workbook.Sheets[sheetName];
  const table = XLSX.utils.sheet_to_html(sheet, { id: 'sheet-preview', editable: false });
  return wrapSpreadsheetPreviewHtml(table);
}
