import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { getToken } from '@/src/lib/api';
import { getPdfContentDownloadProxyUrl } from '@/src/lib/media-url';

function spreadsheetMime(filename: string): string {
  if (/\.xlsx(\?|$)/i.test(filename)) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (/\.xls(\?|$)/i.test(filename)) return 'application/vnd.ms-excel';
  if (/\.ods(\?|$)/i.test(filename)) return 'application/vnd.oasis.opendocument.spreadsheet';
  if (/\.csv(\?|$)/i.test(filename)) return 'text/csv';
  return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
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
  if (/\.(xls|xlsx|ods|csv)(\?|$)/i.test(fileUrl)) {
    const m = fileUrl.match(/\.(xls|xlsx|ods|csv)(\?|$)/i);
    if (m) {
      const ext = `.${m[1].toLowerCase()}`;
      return safeTitle.toLowerCase().endsWith(ext) ? safeTitle : `${safeTitle}${ext}`;
    }
  }
  return safeTitle.toLowerCase().endsWith('.xlsx') ? safeTitle : `${safeTitle}.xlsx`;
}

/** Download spreadsheet/office file and open share sheet (Excel, Drive, etc.). */
export async function openDocumentDownload(fileUrl: string, title?: string): Promise<void> {
  const filename = downloadFilename(title || 'document', fileUrl);
  const downloadUrl = await getPdfContentDownloadProxyUrl(fileUrl, filename);
  if (!downloadUrl) throw new Error('Missing file URL');

  const token = await getToken();
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) throw new Error('Device storage unavailable');

  const dest = `${cacheDir}${filename.replace(/[^\w.\-]+/g, '_')}`;
  const { status } = await FileSystem.downloadAsync(downloadUrl, dest, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (status < 200 || status >= 300) {
    throw new Error(`Download failed (${status})`);
  }

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(dest, {
    mimeType: spreadsheetMime(filename),
    dialogTitle: `Open ${filename}`,
  });

  await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => undefined);
}
