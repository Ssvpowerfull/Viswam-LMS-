import {
  confirmAdminOttDownload,
  confirmAdminOttStreamStart,
  confirmStudentOttDownload,
  confirmTeacherOttDownload,
  confirmStudentOttStreamStart,
  confirmTeacherOttStreamStart,
  fetchAdminSchoolOttQuota,
  fetchStudentOttCatalog,
  fetchStudentOttQuota,
  fetchTeacherOttCatalog,
  fetchTeacherOttQuota,
  requestAdminOttDownload,
  requestAdminOttStream,
  requestStudentOttDownload,
  requestStudentOttStream,
  requestTeacherOttDownload,
  requestTeacherOttStream,
  type OttDeliveryMode,
  type SchoolOttQuota,
  type TeacherOttVideo,
} from '@/lib/ott/quota-api';
import {
  downloadTvOttToDevice,
  hasTvOfflineVideo,
  listTvOfflineVideos,
  type TvDownloadProgress,
  type TvOfflineRecord,
} from './tv-offline-store';

export type TvOttRole = 'student' | 'teacher' | 'admin';

export function resolveTvOttRole(): TvOttRole | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const user = JSON.parse(raw) as { role?: string };
    if (user.role === 'student') return 'student';
    if (user.role === 'teacher') return 'teacher';
    if (user.role === 'admin') return 'admin';
    return null;
  } catch {
    return null;
  }
}

export function resolveTvOttMode(quota: SchoolOttQuota | null): OttDeliveryMode {
  return (
    quota?.ottMode ||
    quota?.delivery?.mode ||
    (quota?.streamingEnabled && !quota?.downloadsEnabled
      ? 'stream'
      : quota?.downloadsEnabled && !quota?.streamingEnabled
        ? 'download'
        : 'hybrid')
  );
}

export function tvStreamingEnabled(quota: SchoolOttQuota | null, mode: OttDeliveryMode): boolean {
  if (quota?.streamingEnabled === false && mode !== 'download') return false;
  if (mode === 'download') return false;
  return quota?.streamingEnabled !== false;
}

export function tvDownloadsEnabled(quota: SchoolOttQuota | null, mode: OttDeliveryMode): boolean {
  if (quota?.downloadsEnabled === false && mode !== 'stream') return false;
  if (mode === 'stream') return false;
  return quota?.downloadsEnabled !== false;
}

export async function fetchTvOttQuota(role: TvOttRole): Promise<SchoolOttQuota | null> {
  if (role === 'student') return fetchStudentOttQuota();
  if (role === 'admin') return fetchAdminSchoolOttQuota();
  return fetchTeacherOttQuota();
}

export async function fetchTvOttCatalog(role: TvOttRole): Promise<TeacherOttVideo[]> {
  if (role === 'student') return fetchStudentOttCatalog();
  return fetchTeacherOttCatalog();
}

export async function requestTvOttStream(role: TvOttRole, contentId: string) {
  if (role === 'student') return requestStudentOttStream(contentId);
  if (role === 'admin') return requestAdminOttStream(contentId);
  return requestTeacherOttStream(contentId);
}

export async function confirmTvOttStreamStart(role: TvOttRole, contentId: string) {
  if (role === 'student') return confirmStudentOttStreamStart(contentId);
  if (role === 'admin') return confirmAdminOttStreamStart(contentId);
  return confirmTeacherOttStreamStart(contentId);
}

export async function requestTvOttDownload(role: TvOttRole, contentId: string) {
  if (role === 'student') return requestStudentOttDownload(contentId);
  if (role === 'admin') return requestAdminOttDownload(contentId);
  return requestTeacherOttDownload(contentId);
}

export async function confirmTvOttDownload(role: TvOttRole, contentId: string, bytes: number) {
  if (role === 'student') return confirmStudentOttDownload(contentId, bytes);
  if (role === 'admin') return confirmAdminOttDownload(contentId, bytes);
  return confirmTeacherOttDownload(contentId, bytes);
}

export async function downloadTvOttVideo(
  role: TvOttRole,
  contentId: string,
  title: string,
  onProgress?: (p: TvDownloadProgress) => void,
): Promise<TvOfflineRecord> {
  if (await hasTvOfflineVideo(contentId, role)) {
    const local = (await listTvOfflineVideos(role)).find((r) => r.contentId === contentId);
    if (local) return local;
  }

  const req = await requestTvOttDownload(role, contentId);
  if (!req.ok || !req.data?.downloadUrl) {
    throw new Error(req.message || 'Download not allowed');
  }
  const saved = await downloadTvOttToDevice(
    contentId,
    req.data.downloadUrl,
    req.data.title || title,
    role,
    onProgress,
  );
  const confirm = await confirmTvOttDownload(role, contentId, saved.bytes);
  if (!confirm.ok) {
    throw new Error(confirm.message || 'Could not confirm download with server');
  }
  return saved;
}

export function groupVideosBySubject(videos: TeacherOttVideo[]): { name: string; videos: TeacherOttVideo[] }[] {
  const map = new Map<string, TeacherOttVideo[]>();
  for (const video of videos) {
    const key = video.subjectName?.trim() || 'General';
    const list = map.get(key) ?? [];
    list.push(video);
    map.set(key, list);
  }
  return Array.from(map.entries())
    .map(([name, items]) => ({ name, videos: items }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
