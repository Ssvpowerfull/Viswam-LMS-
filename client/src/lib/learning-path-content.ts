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
  if (item.contentChannel === 'learning_path') return isYoutubeContent(item) || t === 'video';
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
  if (isSpreadsheetDocumentUrl(url)) return true;
  const title = String(item.title || '').trim();
  if (/\.(xls|xlsx|ods|csv)(\s|$)/i.test(title)) return true;
  return false;
}

export function isPdfDocumentUrl(url?: string): boolean {
  return /\.pdf(\?|$)/i.test(String(url || '').trim());
}

export function isDocumentContent(item: LearningPathItem): boolean {
  const t = String(item.type || '').toLowerCase();
  if (['textbook', 'workbook', 'material', 'homework'].includes(t)) return true;
  const url = contentPlaybackUrl(item).toLowerCase();
  if (url.endsWith('.pdf')) return true;
  if (isOfficeDocumentUrl(url)) return true;
  if (item.contentChannel === 'curriculum' && !isYoutubeContent(item)) return true;
  return false;
}

/** PDF iframe preview — not Word/Excel/PowerPoint (those should download/open externally). */
export function isPdfPreviewableDocument(item: LearningPathItem): boolean {
  if (!isDocumentContent(item)) return false;
  if (isSpreadsheetDocument(item)) return false;
  const url = contentPlaybackUrl(item);
  if (isOfficeDocumentUrl(url)) return false;
  if (isPdfDocumentUrl(url)) return true;
  const t = String(item.type || '').toLowerCase();
  return ['textbook', 'workbook', 'material', 'homework'].includes(t);
}

export function isSpreadsheetPreviewableDocument(item: LearningPathItem): boolean {
  return isDocumentContent(item) && isSpreadsheetDocument(item);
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
