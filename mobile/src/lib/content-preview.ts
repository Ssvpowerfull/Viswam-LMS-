import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';

export const CONTENT_STUDIO_TYPES = [
  'TextBook',
  'Workbook',
  'Material',
  'Audio',
  'Video',
] as const;

export type ContentStudioType = (typeof CONTENT_STUDIO_TYPES)[number];

export function isPdfContent(fileUrl?: string, type?: string): boolean {
  if (!fileUrl?.trim()) return false;
  if (/\.pdf(\?|$)/i.test(fileUrl)) return true;
  const t = String(type || '').toLowerCase();
  return t === 'textbook' || t === 'workbook' || t === 'material' || t === 'pdf';
}

export type PreviewMode = 'pdf' | 'youtube' | 'video';

export function getPreviewModeForItem(item: LearningPathItem): PreviewMode | null {
  if (isDocumentContent(item)) return 'pdf';
  if (isLearningPathVideoContent(item)) {
    const url = contentPlaybackUrl(item);
    return getYouTubeEmbedUrl(url) ? 'youtube' : 'video';
  }
  return null;
}

export function pickerMimeForType(type: ContentStudioType): string | string[] {
  if (type === 'Video') return 'video/*';
  if (type === 'Audio') return 'audio/*';
  return 'application/pdf';
}
