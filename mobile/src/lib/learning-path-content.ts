/** Shared content helpers (parity with web client). */

export type LearningPathItem = {
  _id?: string;
  id?: string;
  title?: string;
  type?: string;
  contentType?: string;
  fileUrl?: string;
  fileUrls?: string[];
  youtubeUrl?: string;
  contentChannel?: string;
  superAdminUsername?: string;
};

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|mp3|wav|m4a|aac|ogg)(\?|$)/i;

export function normalizeLearningPathItem(
  row: LearningPathItem & { contentType?: string },
): LearningPathItem {
  return {
    ...row,
    type: row.type || row.contentType,
  };
}

export function contentPlaybackUrl(item: LearningPathItem): string {
  const direct = String(item.fileUrl || item.youtubeUrl || '').trim();
  if (direct) return direct;
  const urls = item.fileUrls;
  if (Array.isArray(urls)) {
    for (const entry of urls) {
      const u = String(entry || '').trim();
      if (u) return u;
    }
  }
  return '';
}

export function isYoutubeUrl(rawUrl: string): boolean {
  const url = String(rawUrl || '').trim().toLowerCase();
  return (
    url.includes('youtube.com') ||
    url.includes('youtu.be') ||
    url.includes('youtube-nocookie.com')
  );
}

export function isYoutubeContent(item: LearningPathItem): boolean {
  return isYoutubeUrl(contentPlaybackUrl(item));
}

const YOUTUBE_ID_RE = /^[\w-]{11}$/;

function firstPathSegment(pathname: string): string {
  return String(pathname || '')
    .split('/')
    .filter(Boolean)[0] || '';
}

/** Extract an 11-char YouTube video id from watch / share / embed / Shorts / live URLs. */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = firstPathSegment(parsed.pathname);
      return YOUTUBE_ID_RE.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host.endsWith('youtube-nocookie.com')
    ) {
      const fromQuery = parsed.searchParams.get('v');
      if (fromQuery && YOUTUBE_ID_RE.test(fromQuery)) return fromQuery;

      if (parsed.pathname.includes('attribution_link')) {
        const nested = parsed.searchParams.get('u');
        if (nested) {
          const decoded = decodeURIComponent(nested);
          return extractYouTubeVideoId(
            decoded.startsWith('http') ? decoded : `https://www.youtube.com${decoded.startsWith('/') ? '' : '/'}${decoded}`,
          );
        }
      }

      const parts = parsed.pathname.split('/').filter(Boolean);
      const markers = new Set(['embed', 'shorts', 'live', 'v', 'e', 'watch']);
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (markers.has(parts[i]) && YOUTUBE_ID_RE.test(parts[i + 1])) {
          return parts[i + 1];
        }
      }
    }
  } catch {
    /* fall through to regex */
  }

  const match = raw.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v|e|watch)\/|watch\?(?:[^#]*&)?v=|&v=)([a-zA-Z0-9_-]{11})/,
  );
  return match?.[1] || null;
}

export function getYouTubeEmbedUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`;
}

/** Canonical watch URL so Linking.openURL can hand off to the YouTube app. */
export function getYouTubeWatchUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (videoId) return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const raw = String(rawUrl || '').trim();
  if (!raw || !isYoutubeUrl(raw)) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function looksLikeMediaFile(url: string): boolean {
  return VIDEO_EXT.test(String(url || '').toLowerCase());
}

/** Uploaded stream files for Viswam OTT (not YouTube learning paths). */
export function isOttVideoContent(item: LearningPathItem): boolean {
  if (item.contentChannel !== 'ott') return false;
  if (isYoutubeContent(item)) return false;
  const t = String(item.type || '').toLowerCase();
  const url = contentPlaybackUrl(item).toLowerCase();
  if (isYoutubeUrl(url)) return false;
  return t === 'video' || t === 'audio' || looksLikeMediaFile(url) || url.includes('/uploads/') || url.startsWith('http');
}

export function isVideoContent(item: LearningPathItem): boolean {
  if (isOttVideoContent(item)) return true;
  const t = String(item.type || '').toLowerCase();
  if (t === 'video' || t === 'audio') return true;
  const url = contentPlaybackUrl(item);
  if (looksLikeMediaFile(url)) return true;
  if (item.contentChannel === 'learning_path') return isYoutubeContent(item) || t === 'video' || t === 'audio';
  return isYoutubeContent(item);
}

export function isLearningPathVideoContent(item: LearningPathItem): boolean {
  if (isDocumentContent(item)) return false;
  if (isOttVideoContent(item)) return false;
  return isVideoContent(item);
}

const OFFICE_DOC_EXT = /\.(doc|docx|ppt|pptx|xls|xlsx|odt|ods|odp)(\?|$)/i;

export function isOfficeDocumentUrl(url?: string): boolean {
  return OFFICE_DOC_EXT.test(String(url || '').trim());
}

export function isSpreadsheetDocumentUrl(url?: string): boolean {
  return /\.(xls|xlsx|ods|csv)(\?|$)/i.test(String(url || '').trim());
}

export function isSpreadsheetDocument(item: LearningPathItem): boolean {
  const url = contentPlaybackUrl(item);
  if (isSpreadsheetDocumentUrl(url)) return true;
  const title = String(item.title || '').trim();
  if (/\.(xls|xlsx|ods|csv)(\s|$)/i.test(title)) return true;
  return false;
}

export function isPdfDocumentUrl(url?: string): boolean {
  return /\.pdf(\?|$)/i.test(String(url || '').trim());
}

export function isDocumentContent(item: LearningPathItem): boolean {
  const normalized = normalizeLearningPathItem(item);
  const t = String(normalized.type || '').toLowerCase();
  if (t === 'video' || t === 'audio') return false;
  const url = contentPlaybackUrl(normalized).toLowerCase();
  if (looksLikeMediaFile(url)) return false;
  if (['textbook', 'workbook', 'material', 'homework'].includes(t)) return true;
  if (url.endsWith('.pdf')) return true;
  if (isOfficeDocumentUrl(url)) return true;
  if (normalized.contentChannel === 'curriculum' && !isYoutubeContent(normalized)) return true;
  return false;
}

export function isPdfPreviewableDocument(item: LearningPathItem): boolean {
  if (!isDocumentContent(item)) return false;
  if (isSpreadsheetDocument(item)) return false;
  const normalized = normalizeLearningPathItem(item);
  const url = contentPlaybackUrl(normalized);
  if (isOfficeDocumentUrl(url)) return false;
  if (isPdfDocumentUrl(url)) return true;
  const t = String(normalized.type || '').toLowerCase();
  return ['textbook', 'workbook', 'material', 'homework'].includes(t);
}

export function isSpreadsheetPreviewableDocument(item: LearningPathItem): boolean {
  return isDocumentContent(item) && isSpreadsheetDocument(item);
}

export type LearningPathContentDisplayKind =
  | 'ott'
  | 'video'
  | 'spreadsheet'
  | 'pdf'
  | 'document'
  | 'content';

export function learningPathContentTypeLabel(item: LearningPathItem): string {
  const normalized = normalizeLearningPathItem(item);
  const t = String(normalized.type || '').trim();
  if (t === 'TextBook') return 'Textbook';
  if (t) return t;

  const url = contentPlaybackUrl(normalized);
  if (isSpreadsheetDocumentUrl(url)) return 'Spreadsheet';
  if (isPdfDocumentUrl(url)) return 'PDF';
  if (/\.(doc|docx)(\?|$)/i.test(url)) return 'Document';
  if (/\.(ppt|pptx)(\?|$)/i.test(url)) return 'Presentation';
  if (isOfficeDocumentUrl(url)) return 'Document';
  if (isOttVideoContent(normalized)) return 'OTT video';
  if (isLearningPathVideoContent(normalized)) return 'Video';
  if (isDocumentContent(normalized)) return 'Document';
  return 'Content';
}

export function learningPathContentDisplayKind(item: LearningPathItem): LearningPathContentDisplayKind {
  const normalized = normalizeLearningPathItem(item);
  if (isOttVideoContent(normalized)) return 'ott';
  if (isLearningPathVideoContent(normalized)) return 'video';
  if (isSpreadsheetPreviewableDocument(normalized)) return 'spreadsheet';
  if (isPdfPreviewableDocument(normalized)) return 'pdf';
  if (isDocumentContent(normalized)) return 'document';
  return 'content';
}
