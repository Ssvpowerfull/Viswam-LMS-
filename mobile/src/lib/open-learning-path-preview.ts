import { Alert } from 'react-native';
import { getPreviewModeForItem, isAudioContent } from '@/src/lib/content-preview';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  getYouTubeWatchUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOfficeDocumentUrl,
  isOttVideoContent,
  isPdfPreviewableDocument,
  isSpreadsheetDocument,
  isSpreadsheetDocumentUrl,
  isVideoContent,
  isYoutubeContent,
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
import { openDocumentDownload } from '@/src/lib/save-document-download';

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
  if (isYoutubeContent(item) || getYouTubeEmbedUrl(url)) {
    const watch = getYouTubeWatchUrl(url) || (url.startsWith('http') ? url : resolveMediaUrl(url));
    return {
      title,
      mode: 'youtube',
      url: getYouTubeEmbedUrl(url) || watch,
      openExternalUrl: watch,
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
    if (isSpreadsheetDocument(item) || isSpreadsheetDocumentUrl(url)) {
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
      try {
        await openDocumentDownload(url, title);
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
  if (mode === 'youtube' || isYoutubeContent(item)) {
    const watch = getYouTubeWatchUrl(url) || (url.startsWith('http') ? url : resolveMediaUrl(url));
    return {
      title,
      mode: 'youtube',
      url: getYouTubeEmbedUrl(url) || watch,
      openExternalUrl: watch,
    };
  }

  return buildVideoPreviewState(item, title);
}
