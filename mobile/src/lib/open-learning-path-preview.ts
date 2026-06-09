import { Alert } from 'react-native';
import { getPreviewModeForItem } from '@/src/lib/content-preview';
import { requestOttStream, type OttAudience } from '@/src/lib/ott-api';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  isVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import {
  fetchPdfPreviewAsDataUrl,
  getOttContentDownloadProxyUrl,
  getPdfContentDownloadProxyUrl,
  getPdfOpenUrl,
  resolveMediaUrl,
} from '@/src/lib/media-url';

export type LearningPathPreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video';
  url: string;
  openExternalUrl?: string;
};

type OpenOpts = {
  /** Optional: open Viswam OTT tab instead of inline preview */
  onOtt?: () => void;
  /** Role for Bunny Stream when opening OTT videos */
  ottAudience?: OttAudience;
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
    const previewUrl = await fetchPdfPreviewAsDataUrl(url, title);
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
    if (opts?.onOtt) {
      opts.onOtt();
      return null;
    }
    const contentId = String(item._id || item.id || '').trim();
    const audience = opts?.ottAudience || 'teacher';
    if (contentId) {
      try {
        const res = await requestOttStream(contentId, audience);
        const payload = (res.data as { data?: { playbackUrl?: string; title?: string } })?.data;
        if (res.ok && payload?.playbackUrl) {
          return {
            title: payload.title || title,
            mode: 'youtube',
            url: payload.playbackUrl,
          };
        }
      } catch {
        /* fall back to file proxy */
      }
    }
    return buildVideoPreviewState(item, title);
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
