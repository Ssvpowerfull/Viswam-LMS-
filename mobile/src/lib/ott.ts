import { apiFetch } from './api';
import { resolveMediaUrl } from './media-url';

export type OttVideo = {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  youtubeUrl?: string;
  isYouTubeVideo?: boolean;
  subjectName?: string;
  classLabel?: string;
  durationSeconds?: number;
  /** ISO upload time, for a real "Recently Added" order (HUI-102). */
  createdAt?: string;
};

function mapContent(c: Record<string, unknown>): OttVideo {
  const subject = c.subject as Record<string, unknown> | undefined;
  let fileUrl = String(c.fileUrl || '');
  const isYt = fileUrl.includes('youtube.com') || fileUrl.includes('youtu.be');
  if (fileUrl && !isYt) fileUrl = resolveMediaUrl(fileUrl);

  const classNum =
    c.classNumber != null
      ? String(c.classNumber)
      : subject?.classNumber != null
        ? String(subject.classNumber)
        : '';

  return {
    id: String(c._id || c.id),
    title: String(c.title || 'Untitled'),
    description: String(c.description || ''),
    thumbnailUrl: c.thumbnailUrl ? resolveMediaUrl(String(c.thumbnailUrl)) : undefined,
    videoUrl: isYt ? undefined : fileUrl,
    youtubeUrl: isYt ? fileUrl : undefined,
    isYouTubeVideo: isYt,
    subjectName: String(subject?.name || 'General').replace(/_\d+$/, '').replace(/_/g, ' '),
    classLabel: classNum ? `Class ${classNum}` : '',
    durationSeconds: Number(c.duration) || 0,
    createdAt: c.createdAt ? String(c.createdAt) : undefined,
  };
}

export async function fetchOttCatalog(): Promise<{ videos: OttVideo[]; message?: string }> {
  const res = await apiFetch<{ success?: boolean; data?: unknown[]; message?: string }>(
    '/api/student/vishwam-edu-content?type=Video&channel=ott',
  );
  if (!res.ok) {
    return { videos: [], message: res.message || 'Could not load videos' };
  }
  const list = Array.isArray(res.data?.data) ? res.data.data : [];
  return {
    videos: list.map((row) => mapContent(row as Record<string, unknown>)),
    message: res.data?.message,
  };
}

export async function postWatchProgress(payload: {
  contentId: string;
  positionSeconds: number;
  durationSeconds: number;
  title?: string;
}): Promise<void> {
  await apiFetch('/api/student/ott/progress', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchContinueWatchingIds(): Promise<string[]> {
  const res = await apiFetch<{ data?: string[] }>('/api/student/ott/continue-watching');
  if (!res.ok) return [];
  return (res.data?.data || []).map(String);
}

export function groupBySubject(videos: OttVideo[]): { title: string; videos: OttVideo[] }[] {
  const map = new Map<string, OttVideo[]>();
  for (const v of videos) {
    const key = v.subjectName || 'General';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(v);
  }
  return [...map.entries()].map(([title, vids]) => ({ title, videos: vids }));
}
