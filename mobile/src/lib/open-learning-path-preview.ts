import { Alert, Linking } from 'react-native';
import { getPreviewModeForItem, isAudioContent } from '@/src/lib/content-preview';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOfficeDocumentUrl,
  isOttVideoContent,
  isPdfPreviewableDocument,
  isSpreadsheetDocumentUrl,
  isVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { resolveMediaUrl } from '@/src/lib/media-url';
import {
  fetchPdfPreviewAsDataUrl,
  getOttContentDownloadProxyUrl,
  getPdfContentDownloadProxyUrl,
  getPdfOpenUrl,
} from '@/src/lib/media-url';

export type LearningPathPreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | 'audio' | 'spreadsheet';
  url: string;
  openExternalUrl?: string;
};

type OpenOpts = {
  onError?: (message: string) => void;
};

async function buildVideoPreviewState(
  item: LearningPathItem,
  title: string,
): Promise<LearningPathPreviewState | null> {
  const url = contentPlaybackUrl(item);
  if (!url) return null;
  const embed = getYouTubeEmbedUrl(url);
  if (embed) {
    return {
      title,
      mode: 'youtube',
      url: embed,
      openExternalUrl: url.startsWith('http') ? url : resolveMediaUrl(url),
    };
  }
  const resolved = resolveMediaUrl(url);
  const streamUrl =
    (await getOttContentDownloadProxyUrl(url, title)) ||
    (await getPdfContentDownloadProxyUrl(url, title)) ||
    resolved;
  return {
    title,
    mode: 'video',
    url: streamUrl,
  };
}

export async function buildLearningPathPreviewState(
  row: LearningPathItem & { fileUrls?: string[] },
  opts?: OpenOpts,
): Promise<LearningPathPreviewState | null> {
  const item = normalizeLearningPathItem(row);
  const title = row.title || 'Content';
  const url = contentPlaybackUrl(item);

  if (!url) {
    const msg = 'This item has no file attached yet.';
    opts?.onError?.(msg);
    Alert.alert('Cannot open', msg);
    return null;
  }

  if (isDocumentContent(item)) {
    if (isSpreadsheetDocumentUrl(url)) {
      const downloadUrl =
        (await getPdfContentDownloadProxyUrl(url, title)) || getPdfOpenUrl(url);
      return {
        title,
        mode: 'spreadsheet',
        url,
        openExternalUrl: downloadUrl,
      };
    }

    if (isOfficeDocumentUrl(url)) {
      const downloadUrl =
        (await getPdfContentDownloadProxyUrl(url, title)) || getPdfOpenUrl(url);
      try {
        const opened = await Linking.openURL(downloadUrl);
        if (!opened) {
          throw new Error('Could not open download link on this device.');
        }
      } catch {
        const msg =
          'This document is not on the server. Re-upload it in Content Studio, or try again when online.';
        opts?.onError?.(msg);
        Alert.alert('Cannot open', msg);
      }
      return null;
    }

    if (!isPdfPreviewableDocument(item)) {
      const msg = 'Preview is not available for this file type.';
      opts?.onError?.(msg);
      Alert.alert('Cannot open', msg);
      return null;
    }

    let previewUrl = '';
    try {
      previewUrl = await fetchPdfPreviewAsDataUrl(url, title);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not load PDF preview. Check your connection and try again.';
      opts?.onError?.(msg);
      Alert.alert('Cannot open', msg);
      return null;
    }
    if (!previewUrl) {
      const msg = 'Could not load PDF preview. Check your connection and try again.';
      opts?.onError?.(msg);
      Alert.alert('Cannot open', msg);
      return null;
    }
    const downloadUrl =
      (await getPdfContentDownloadProxyUrl(url, title)) || getPdfOpenUrl(url);
    return {
      title,
      mode: 'pdf',
      url: previewUrl,
      openExternalUrl: downloadUrl,
    };
  }

  if (isOttVideoContent(item)) {
    return null;
  }

  if (isAudioContent(item)) {
    const resolved = resolveMediaUrl(url);
    const streamUrl =
      (await getPdfContentDownloadProxyUrl(url, title)) || resolved;
    return {
      title,
      mode: 'audio',
      url: streamUrl,
      openExternalUrl: streamUrl,
    };
  }

  if (!isLearningPathVideoContent(item) && !isVideoContent(item)) {
    const msg = 'Preview is not available for this content type.';
    opts?.onError?.(msg);
    Alert.alert('Cannot open', msg);
    return null;
  }

  const mode = getPreviewModeForItem(item);
  if (mode === 'youtube') {
    const embed = getYouTubeEmbedUrl(url);
    return {
      title,
      mode: 'youtube',
      url: embed || url,
      openExternalUrl: url.startsWith('http') ? url : resolveMediaUrl(url),
    };
  }

  return buildVideoPreviewState(item, title);
}
