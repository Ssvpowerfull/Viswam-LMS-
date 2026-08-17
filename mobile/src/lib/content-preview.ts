import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOfficeDocumentUrl,
  isOttVideoContent,
  isSpreadsheetDocument,
  isSpreadsheetDocumentUrl,
  isYoutubeContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';

export const CURRICULUM_CONTENT_TYPES = [
  'TextBook',
  'Workbook',
  'Material',
  'Audio',
] as const;

export const CONTENT_STUDIO_TYPES = [
  ...CURRICULUM_CONTENT_TYPES,
  'Video',
] as const;

export type CurriculumContentType = (typeof CURRICULUM_CONTENT_TYPES)[number];
export type ContentStudioType = (typeof CONTENT_STUDIO_TYPES)[number];

export function isPdfContent(fileUrl?: string, type?: string): boolean {
  if (!fileUrl?.trim()) return false;
  if (isOfficeDocumentUrl(fileUrl)) return false;
  if (/\.pdf(\?|$)/i.test(fileUrl)) return true;
  const t = String(type || '').toLowerCase();
  return t === 'textbook' || t === 'workbook' || t === 'material' || t === 'pdf';
}

export type PreviewMode = 'pdf' | 'youtube' | 'video' | 'audio' | 'spreadsheet';

export function isAudioContent(item: LearningPathItem): boolean {
  const t = String(normalizeLearningPathItem(item).type || '').toLowerCase();
  return t === 'audio';
}

export function getPreviewModeForItem(item: LearningPathItem): PreviewMode | null {
  if (isDocumentContent(item)) {
    const url = contentPlaybackUrl(item);
    if (isSpreadsheetDocument(item) || isSpreadsheetDocumentUrl(url)) return 'spreadsheet';
    if (isOfficeDocumentUrl(url)) return null;
    return 'pdf';
  }
  if (isAudioContent(item)) return 'audio';
  if (isLearningPathVideoContent(item) || isOttVideoContent(item)) {
    const url = contentPlaybackUrl(item);
    if (isYoutubeContent(item) || getYouTubeEmbedUrl(url)) return 'youtube';
    return 'video';
  }
  return null;
}

export function pickerMimeForType(type: ContentStudioType): string | string[] {
  if (type === 'Video') return 'video/*';
  if (type === 'Audio') return 'audio/*';
  return [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
  ];
}
