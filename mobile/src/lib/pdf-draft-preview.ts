import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { resolvePdfPreviewUrl } from '@/src/lib/media-url';

/**
 * Preview a just-picked PDF from device cache (no server fetch — avoids Android download popup).
 * Falls back to content-preview proxy when only server fileUrl is available.
 */
export async function resolveDraftPdfPreviewUrl(opts: {
  localUri?: string | null;
  serverFileUrl?: string;
  title?: string;
}): Promise<string> {
  const { localUri, serverFileUrl, title } = opts;

  if (localUri?.trim()) {
    const uri = localUri.trim();
    if (uri.startsWith('blob:') || uri.startsWith('data:')) {
      return uri;
    }
    if (Platform.OS === 'web') {
      return uri;
    }
    try {
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:application/pdf;base64,${base64}`;
    } catch {
      /* fall through to server URL */
    }
  }

  if (serverFileUrl?.trim()) {
    return resolvePdfPreviewUrl(serverFileUrl, title);
  }

  return '';
}
