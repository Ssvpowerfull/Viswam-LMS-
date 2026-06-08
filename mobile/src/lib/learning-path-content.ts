/** Shared content helpers (parity with web client). */

export type LearningPathItem = {
  _id?: string;
  id?: string;
  title?: string;
  type?: string;
  contentType?: string;
  fileUrl?: string;
  contentChannel?: string;
};

export function normalizeLearningPathItem(
  row: LearningPathItem & { contentType?: string },
): LearningPathItem {
  return {
    ...row,
    type: row.type || row.contentType,
  };
}

export function contentPlaybackUrl(item: LearningPathItem): string {
  return String(item.fileUrl || '').trim();
}

export function isYoutubeContent(item: LearningPathItem): boolean {
  const url = contentPlaybackUrl(item).toLowerCase();
  return url.includes('youtube.com') || url.includes('youtu.be');
}

export function getYouTubeEmbedUrl(rawUrl: string): string | null {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    let videoId = parsed.searchParams.get('v');
    if (!videoId && parsed.hostname.includes('youtu.be')) {
      videoId = parsed.pathname.replace(/^\//, '').split('/')[0] || null;
    }
    if (!videoId) return null;
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`;
  } catch {
    return null;
  }
}

export function isDocumentContent(item: LearningPathItem): boolean {
  const normalized = normalizeLearningPathItem(item);
  const t = String(normalized.type || '').toLowerCase();
  if (['textbook', 'workbook', 'material', 'homework'].includes(t)) return true;
  const url = contentPlaybackUrl(normalized).toLowerCase();
  if (url.endsWith('.pdf')) return true;
  if (normalized.contentChannel === 'curriculum' && !isYoutubeContent(normalized)) return true;
  return false;
}

export function isOttVideoContent(item: LearningPathItem): boolean {
  if (item.contentChannel !== 'ott') return false;
  if (isYoutubeContent(item)) return false;
  const t = String(item.type || '').toLowerCase();
  const url = contentPlaybackUrl(item).toLowerCase();
  return t === 'video' || t === 'audio' || url.includes('/uploads/') || url.startsWith('http');
}

export function isLearningPathVideoContent(item: LearningPathItem): boolean {
  if (isDocumentContent(item)) return false;
  if (isOttVideoContent(item)) return false;
  const t = String(item.type || '').toLowerCase();
  if (t === 'video' || t === 'audio') return true;
  if (item.contentChannel === 'learning_path') return isYoutubeContent(item) || t === 'video';
  return isYoutubeContent(item);
}
