/** Shared helpers for Learning Paths (textbooks + YouTube + teacher videos). */

import { sortLearningPathContentRows } from "@/lib/catalog-order";

export type LearningPathItem = {
  _id?: string;
  id?: string;
  title?: string;
  description?: string;
  type?: string;
  contentType?: string;
  fileUrl?: string;
  fileUrls?: string[];
  youtubeUrl?: string;
  contentChannel?: string;
  subject?: string | { _id?: string; name?: string };
  catalogOrder?: number;
  chapter?: string;
  module?: string;
  createdAt?: string;
  date?: string;
};

export function normalizeLearningPathItem(
  row: LearningPathItem & { contentType?: string },
): LearningPathItem {
  return {
    ...row,
    type: row.type || row.contentType,
  };
}

export function getContentSubjectId(content: LearningPathItem): string | null {
  const subj = content?.subject;
  if (subj == null) return null;
  if (typeof subj === 'object' && subj._id != null) return String(subj._id);
  if (typeof subj === 'string' && subj.trim()) return subj.trim();
  return null;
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

export function isYoutubeContent(item: LearningPathItem): boolean {
  const url = contentPlaybackUrl(item).toLowerCase();
  return url.includes('youtube.com') || url.includes('youtu.be');
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv|mp3|wav|m4a|aac|ogg)(\?|$)/i;

function looksLikeMediaFile(url: string): boolean {
  return VIDEO_EXT.test(String(url || '').toLowerCase());
}

/** Extract an 11-char YouTube video id from common watch / share / embed / Shorts URLs. */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[\w-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host.endsWith('youtube-nocookie.com')
    ) {
      const fromQuery = parsed.searchParams.get('v');
      if (fromQuery && /^[\w-]{11}$/.test(fromQuery)) return fromQuery;

      const parts = parsed.pathname.split('/').filter(Boolean);
      const markers = new Set(['embed', 'shorts', 'live', 'v', 'e']);
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (markers.has(parts[i]) && /^[\w-]{11}$/.test(parts[i + 1])) {
          return parts[i + 1];
        }
      }
    }
  } catch {
    /* fall through to regex */
  }

  const match = raw.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v|e)\/|watch\?(?:[^#]*&)?v=|&v=)([a-zA-Z0-9_-]{11})/,
  );
  return match?.[1] || null;
}

export function getYouTubeEmbedUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`;
}

/** YouTube / learning_path videos (not Viswam OTT uploads). */
export function isLearningPathVideoContent(item: LearningPathItem): boolean {
  if (isDocumentContent(item)) return false;
  if (isOttVideoContent(item)) return false;
  return isVideoContent(item);
}

/** Uploaded stream files for Viswam OTT (not YouTube learning paths). */
export function isOttVideoContent(item: LearningPathItem): boolean {
  if (item.contentChannel !== 'ott') return false;
  if (isYoutubeContent(item)) return false;
  const url = contentPlaybackUrl(item).toLowerCase();
  if (url.includes('youtube.com') || url.includes('youtu.be')) return false;
  const t = String(item.type || '').toLowerCase();
  return t === 'video' || t === 'audio' || url.includes('/uploads/') || url.startsWith('http');
}

export function isVideoContent(item: LearningPathItem): boolean {
  if (isOttVideoContent(item)) return true;
  const t = String(item.type || '').toLowerCase();
  if (t === 'video' || t === 'audio') return true;
  const url = contentPlaybackUrl(item);
  if (looksLikeMediaFile(url)) return true;
  if (item.contentChannel === 'learning_path') {
    return isYoutubeContent(item) || t === 'video' || t === 'audio';
  }
  return isYoutubeContent(item);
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
  const title = String(item.title || '').trim();
  // PDF always wins — microschedule curriculum files are often uploaded as PDFs.
  if (isPdfDocumentUrl(url) || /\.pdf(\s|$)/i.test(title)) return false;
  if (isSpreadsheetDocumentUrl(url)) return true;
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

/** In-app PDF preview — not Word/Excel/PowerPoint (those should download/open externally). */
export function isPdfPreviewableDocument(item: LearningPathItem): boolean {
  if (!isDocumentContent(item)) return false;
  if (isSpreadsheetDocument(item)) return false;
  const url = contentPlaybackUrl(item);
  if (isOfficeDocumentUrl(url) && !isPdfDocumentUrl(url)) return false;
  if (isPdfDocumentUrl(url)) return true;
  const title = String(item.title || '').trim();
  if (/\.pdf(\s|$)/i.test(title)) return true;
  // Microschedule uploads are PDFs; Spaces keys sometimes omit the extension.
  if (/\bmicro[\s_-]*schedule\b/i.test(title)) return true;
  const t = String(item.type || '').toLowerCase();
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

/** Human-readable type for learning-path list subtitles (e.g. "Maths · PDF"). */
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

export function mergeLearningPathItems(...lists: LearningPathItem[][]): LearningPathItem[] {
  const seen = new Set<string>();
  const out: LearningPathItem[] = [];
  for (const list of lists) {
    for (const row of list || []) {
      const id = String(row._id || row.id || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(row);
    }
  }
  return sortLearningPathContentRows(out);
}

/** Admin dashboard deep link into Viswam OTT player */
export function viswamOttWatchUrl(contentId: string): string {
  return `/edu-ott/watch/${encodeURIComponent(contentId)}`;
}

export function viswamOttAdminUrl(contentId?: string, subjectId?: string): string {
  const q = new URLSearchParams({ tab: "eduott" });
  if (contentId) q.set("watch", contentId);
  if (subjectId) q.set("subject", subjectId);
  return `/admin/dashboard?${q.toString()}`;
}

export function filterBySubjectIds(items: LearningPathItem[], subjectIds: string[]): LearningPathItem[] {
  const allowed = new Set(subjectIds.map(String));
  return items.filter((item) => {
    const sid = getContentSubjectId(item);
    return sid && allowed.has(sid);
  });
}
