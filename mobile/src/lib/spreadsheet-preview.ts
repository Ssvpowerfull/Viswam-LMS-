import * as FileSystem from 'expo-file-system/legacy';
import * as XLSX from 'xlsx';
import { getToken } from '@/src/lib/api';
import { getPdfContentDownloadProxyUrl } from '@/src/lib/media-url';

export function isSpreadsheetDocumentUrl(url?: string): boolean {
  return /\.(xls|xlsx|ods)(\?|$)/i.test(String(url || '').trim());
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

export async function fetchSpreadsheetPreviewHtml(
  fileUrl: string,
  title?: string,
): Promise<string> {
  const downloadUrl = await getPdfContentDownloadProxyUrl(fileUrl, title);
  if (!downloadUrl) throw new Error('Missing file URL');

  const token = await getToken();
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) throw new Error('Device storage unavailable');

  const dest = `${cacheDir}sheet-preview-${Date.now()}.xlsx`;
  const { status } = await FileSystem.downloadAsync(downloadUrl, dest, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (status < 200 || status >= 300) {
    throw new Error(`Download failed (${status})`);
  }

  const base64 = await FileSystem.readAsStringAsync(dest, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => undefined);

  const workbook = XLSX.read(base64, { type: 'base64' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return wrapSpreadsheetPreviewHtml('<p>No sheets in this file.</p>');
  }
  const sheet = workbook.Sheets[sheetName];
  const table = XLSX.utils.sheet_to_html(sheet, { id: 'sheet-preview', editable: false });
  return wrapSpreadsheetPreviewHtml(table);
}
