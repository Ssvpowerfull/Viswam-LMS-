import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { API_BASE_URL, getToken } from '@/src/lib/api';

export type PickedSpreadsheet = {
  uri: string;
  name: string;
  mimeType: string;
};

function mimeForFilename(name: string, fallback?: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) {
    return 'application/vnd.ms-excel';
  }
  if (lower.endsWith('.csv')) {
    return 'text/csv';
  }
  return fallback || 'text/csv';
}

/** Copy picked file to cache with a safe .csv/.xlsx name so multer accepts the upload. */
async function prepareFileForUpload(file: PickedSpreadsheet): Promise<PickedSpreadsheet> {
  let name = (file.name || 'upload.csv').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!/\.(csv|xlsx|xls)$/i.test(name)) {
    name = `${name.replace(/\.+$/, '') || 'upload'}.csv`;
  }

  const dest = `${FileSystem.cacheDirectory}csv-upload-${Date.now()}-${name}`;
  await FileSystem.copyAsync({ from: file.uri, to: dest });

  return {
    uri: dest,
    name,
    mimeType: mimeForFilename(name, file.mimeType),
  };
}

/** Open the system file picker for CSV / Excel (permissive types on Android). */
export async function pickSpreadsheetFile(): Promise<PickedSpreadsheet | null> {
  try {
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type:
        Platform.OS === 'android'
          ? '*/*'
          : [
              'text/csv',
              'text/comma-separated-values',
              'text/plain',
              'public.comma-separated-values-text',
              'public.text',
              'com.microsoft.excel.xls',
              'org.openxmlformats.spreadsheetml.sheet',
              'application/vnd.ms-excel',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ],
    });

    if (pick.canceled || !pick.assets?.[0]) {
      return null;
    }

    const asset = pick.assets[0];
    const name = asset.name || 'upload.csv';
    const mimeType =
      asset.mimeType ||
      (name.toLowerCase().endsWith('.xlsx')
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : name.toLowerCase().endsWith('.xls')
          ? 'application/vnd.ms-excel'
          : 'text/csv');

    return { uri: asset.uri, name, mimeType };
  } catch (err) {
    const hint = err instanceof Error ? err.message : 'Could not open file picker';
    throw new Error(hint);
  }
}

export type MultipartUploadResult = {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  message?: string;
};

/** Upload a local file as multipart form field `file` — uses FileSystem.uploadAsync on native. */
export async function uploadMultipartFile(
  apiPath: string,
  file: PickedSpreadsheet,
  extraFields?: Record<string, string>,
): Promise<MultipartUploadResult> {
  const token = await getToken();
  const url = `${API_BASE_URL}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  const prepared = Platform.OS === 'web' ? file : await prepareFileForUpload(file);

  if (Platform.OS === 'web') {
    const fd = new FormData();
    fd.append('file', {
      uri: prepared.uri,
      name: prepared.name,
      type: prepared.mimeType,
    } as unknown as Blob);
    if (extraFields) {
      Object.entries(extraFields).forEach(([key, value]) => {
        if (value) fd.append(key, value);
      });
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      ok: res.ok && json.success !== false,
      status: res.status,
      data: json,
      message: typeof json.message === 'string' ? json.message : undefined,
    };
  }

  try {
    const result = await FileSystem.uploadAsync(url, prepared.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: prepared.mimeType || 'text/csv',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      parameters: extraFields,
    });

    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(result.body) as Record<string, unknown>;
    } catch {
      const body = String(result.body || '');
      if (body.includes('Cannot POST') || body.includes('<!DOCTYPE html>')) {
        throw new Error(
          'Bulk upload is not available on this server yet. Deploy the latest backend, or point EXPO_PUBLIC_API_URL in mobile/.env to your local backend.',
        );
      }
      data = { message: body.slice(0, 300) };
    }

    const httpOk = result.status >= 200 && result.status < 300;
    const apiOk = httpOk && data.success !== false;
    return {
      ok: apiOk,
      status: result.status,
      data,
      message:
        typeof data.message === 'string'
          ? data.message
          : typeof data.hint === 'string'
            ? data.hint
            : apiOk
              ? undefined
              : `Upload failed (${result.status})`,
    };
  } catch (err) {
    const base = err instanceof Error ? err.message : 'Network request failed';
    throw new Error(`${base}. Check API URL in mobile/.env and that the backend is running.`);
  }
}
