import AsyncStorage from '@react-native-async-storage/async-storage';
import { sortLearningPathContentRows } from '@/src/lib/catalog-order';
import { apiFetch, unwrapApiRows } from './api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import type { ServerGamificationProfile } from './gamification';

export type DashboardSubject = {
  _id?: string;
  id?: string;
  name: string;
  description?: string;
  contentCount?: number;
  teacherCount?: number;
};

export type DashboardBootstrap = {
  success?: boolean;
  user?: {
    fullName?: string;
    educationStream?: string;
    overallProgress?: number | null;
    studyStreak?: { current?: number; longest?: number };
  };
  subjects?: DashboardSubject[];
  stats?: {
    subjectCount?: number;
    totalContent?: number;
    quizCount?: number;
    examResultCount?: number;
  };
  studyStreak?: { count?: number; message?: string } | null;
  productScope?: {
    products: Array<{
      productCode: string;
      productName: string;
      structureType?: string;
      posterUrl?: string;
      updatedAt?: string;
      sortOrder?: number;
    }>;
  };
};

const CACHE_KEY = 'viswam_student_dashboard_bootstrap';

export async function clearDashboardBootstrapCache(): Promise<void> {
  await AsyncStorage.removeItem(CACHE_KEY);
}

export async function fetchDashboardBootstrap(): Promise<DashboardBootstrap | null> {
  const res = await apiFetch<DashboardBootstrap>('/api/student/dashboard-bootstrap');
  return res.ok && res.data?.success !== false ? res.data : null;
}

export async function fetchGamificationProfile(): Promise<ServerGamificationProfile | null> {
  const res = await apiFetch<{ data?: ServerGamificationProfile }>(
    '/api/student/gamification-profile',
  );
  return res.ok && res.data?.data ? res.data.data : null;
}

export async function pingStudyStreak(): Promise<{ current: number; longest: number } | null> {
  const res = await apiFetch<{ streak?: { current?: number; longest?: number } }>(
    '/api/student/dashboard/streak/ping',
    { method: 'POST' },
  );
  if (!res.ok || !res.data?.streak) return null;
  return {
    current: res.data.streak.current ?? 0,
    longest: res.data.streak.longest ?? 0,
  };
}

export type StudentSubjectContentRow = {
  _id: string;
  title?: string;
  type?: string;
  contentType?: string;
  fileUrl?: string;
  fileUrls?: string[];
  youtubeUrl?: string;
  contentChannel?: string;
};

export async function fetchLearningPathVideos(): Promise<unknown[]> {
  const res = await apiFetch<{ data?: unknown[] }>(
    '/api/student/vishwam-edu-content?type=Video&channel=learning_path',
  );
  if (!res.ok) return [];
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchStudentSubjectContent(
  subjectId: string,
): Promise<StudentSubjectContentRow[]> {
  const q = encodeURIComponent(subjectId);
  const res = await apiFetch<{ data?: StudentSubjectContentRow[] }>(
    `/api/student/vishwam-edu-content?subject=${q}&channel=learning_path`,
  );
  if (!res.ok) return [];
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export type StudentLearningPathRow = {
  _id: string;
  title?: string;
  type?: string;
  contentType?: string;
  fileUrl?: string;
  fileUrls?: string[];
  classNumber?: string;
  productCode?: string;
  contentChannel?: string;
  catalogOrder?: number;
  createdAt?: string;
  chapter?: string;
  module?: string;
  topic?: string;
  pathTopicFolderId?: string;
  subject?: { name?: string; productCode?: string; classNumber?: string } | string;
};

function mapStudentLearningRow(row: StudentLearningPathRow) {
  const subject =
    row.subject && typeof row.subject === 'object'
      ? row.subject
      : row.subject
        ? { name: String(row.subject) }
        : undefined;
  return {
    _id: String(row._id),
    title: row.title,
    type: row.type || row.contentType,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    classNumber: row.classNumber || (subject && typeof subject === 'object' ? subject.classNumber : undefined),
    productCode: row.productCode || (subject && typeof subject === 'object' ? subject.productCode : undefined),
    contentChannel: row.contentChannel,
    catalogOrder: row.catalogOrder,
    createdAt: row.createdAt,
    chapter: row.chapter,
    module: row.module,
    topic: row.topic,
    pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
    subject,
  };
}

/** Flat rows from student learning-paths API (web parity — includes path folders + catalog order). */
export async function fetchStudentLearningPathRows(): Promise<
  ReturnType<typeof mapStudentLearningRow>[]
> {
  const res = await apiFetch('/api/student/learning-paths/content');
  if (!res.ok) return [];
  const rows = unwrapApiRows<StudentLearningPathRow>(res.data);
  return sortLearningPathContentRows(rows.map(mapStudentLearningRow));
}

/** Licensed learning-path + OTT rows for student My Programs browse. */
export async function fetchStudentLearningPaths(): Promise<ReturnType<typeof mapStudentLearningRow>[]> {
  const primary = await fetchStudentLearningPathRows();
  if (primary.length) return primary;

  const [lpRes, ottRes] = await Promise.all([
    apiFetch('/api/student/vishwam-edu-content?channel=learning_path'),
    apiFetch('/api/student/vishwam-edu-content?channel=ott'),
  ]);
  const lp = lpRes.ok ? unwrapApiRows<StudentLearningPathRow>(lpRes.data).map(mapStudentLearningRow) : [];
  const ott = ottRes.ok ? unwrapApiRows<StudentLearningPathRow>(ottRes.data).map(mapStudentLearningRow) : [];
  const seen = new Set<string>();
  const merged: ReturnType<typeof mapStudentLearningRow>[] = [];
  for (const row of [...lp, ...ott]) {
    const id = String(row._id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(row);
  }
  return sortLearningPathContentRows(merged);
}

export function getStudentFirstName(fullName?: string): string {
  const trimmed = String(fullName || 'Student').trim();
  return trimmed.split(/\s+/)[0] || 'Student';
}
