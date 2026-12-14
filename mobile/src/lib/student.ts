import { loadFailed } from '@/src/lib/http-error';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sortLearningPathContentRows } from '@/src/lib/catalog-order';
import { apiFetch, unwrapApiRows } from './api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import { clearScreenCache, readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';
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
      slots?: import('@/src/lib/teacher-api').TeacherProductSlot[];
      structureType?: string;
      posterUrl?: string;
      updatedAt?: string;
      sortOrder?: number;
    }>;
    /** Live active products - used to filter 21st Century Skills. */
    catalogProducts?: Array<{
      productCode: string;
      productName: string;
      structureType?: string;
      productGroup?: string;
      openAccess?: boolean;
      posterUrl?: string;
      updatedAt?: string;
      sortOrder?: number;
    }>;
  };
  studentClassNumber?: string;
};

const CACHE_KEY = 'viswam_student_dashboard_bootstrap_assignments_v1';
const STUDENT_PATHS_SCREEN_CACHE_KEY = 'student-learning-paths-assignments-v1';
/** Align with My Programs 90s freshness window. */
const BOOTSTRAP_TTL_MS = 90_000;
const PATHS_TTL_MS = 90_000;

/** Mapped row used by My Programs browse (after normalize). */
export type StudentPathBrowseRow = {
  _id: string;
  title?: string;
  type?: string;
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
  abacusCategory?: string;
  abacusLevel?: string;
  pathTopicFolderId?: string;
  subject?: { name?: string; productCode?: string; classNumber?: string } | string;
};

let bootstrapMem: { at: number; data: DashboardBootstrap | null } | null = null;
let bootstrapInflight: Promise<DashboardBootstrap | null> | null = null;
let pathsMem: { at: number; data: StudentPathBrowseRow[] } | null = null;
let pathsInflight: Promise<StudentPathBrowseRow[]> | null = null;

export async function clearDashboardBootstrapCache(): Promise<void> {
  bootstrapMem = null;
  pathsMem = null;
  bootstrapInflight = null;
  pathsInflight = null;
  await AsyncStorage.removeItem(CACHE_KEY);
  await clearScreenCache(STUDENT_PATHS_SCREEN_CACHE_KEY);
}

/** Restore bootstrap from AsyncStorage so My Programs can paint products before network. */
export async function hydrateStudentDashboardFromDisk(): Promise<DashboardBootstrap | null> {
  if (getCachedDashboardBootstrap() !== undefined) {
    return getCachedDashboardBootstrap() ?? null;
  }
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as DashboardBootstrap;
    bootstrapMem = { at: Date.now(), data };
    return data;
  } catch {
    return null;
  }
}

/** Restore paths rows from disk into memory cache. */
export async function hydrateStudentLearningPathsFromScreenCache(): Promise<StudentPathBrowseRow[] | null> {
  if (getCachedStudentLearningPaths() !== undefined) {
    return getCachedStudentLearningPaths() ?? null;
  }
  const persisted = await readScreenCache<StudentPathBrowseRow[]>(STUDENT_PATHS_SCREEN_CACHE_KEY);
  if (!persisted?.length) return null;
  pathsMem = { at: Date.now(), data: persisted };
  return persisted;
}

export function getCachedDashboardBootstrap(): DashboardBootstrap | null | undefined {
  if (!bootstrapMem) return undefined;
  if (Date.now() - bootstrapMem.at > BOOTSTRAP_TTL_MS) return undefined;
  return bootstrapMem.data;
}

export function getCachedStudentLearningPaths(): StudentPathBrowseRow[] | undefined {
  if (!pathsMem) return undefined;
  if (Date.now() - pathsMem.at > PATHS_TTL_MS) return undefined;
  return pathsMem.data;
}

export async function fetchDashboardBootstrap(opts?: {
  refresh?: boolean;
}): Promise<DashboardBootstrap | null> {
  if (!opts?.refresh) {
    const mem = getCachedDashboardBootstrap();
    if (mem !== undefined) return mem;
    if (bootstrapInflight) return bootstrapInflight;
  }

  const run = async () => {
    const res = await apiFetch<DashboardBootstrap>('/api/student/dashboard-bootstrap');
    const data = res.ok && res.data?.success !== false ? res.data : null;
    bootstrapMem = { at: Date.now(), data };
    if (data) {
      void AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data)).catch(() => {});
    }
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    bootstrapInflight = null;
  });
  bootstrapInflight = promise;
  return promise;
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
  if (!res.ok) throw loadFailed(res, 'subject materials');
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
  abacusCategory?: string;
  abacusLevel?: string;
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
    abacusCategory: row.abacusCategory,
    abacusLevel: row.abacusLevel,
    pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
    subject,
  };
}

/** Flat rows from student learning-paths API (web parity - includes path folders + catalog order). */
export async function fetchStudentLearningPathRows(opts?: {
  refresh?: boolean;
}): Promise<{ rows: StudentPathBrowseRow[]; ok: boolean }> {
  if (!opts?.refresh) {
    const cached = getCachedStudentLearningPaths();
    if (cached !== undefined) return { rows: cached, ok: true };
    if (pathsInflight) {
      const rows = await pathsInflight;
      return { rows, ok: true };
    }
  }

  const runRows = async (): Promise<StudentPathBrowseRow[]> => {
    const res = await apiFetch('/api/student/learning-paths/content');
    if (!res.ok) {
      throw new Error('student-learning-paths-failed');
    }
    const rawRows = unwrapApiRows<StudentLearningPathRow>(res.data);
    const data = sortLearningPathContentRows(rawRows.map(mapStudentLearningRow));
    pathsMem = { at: Date.now(), data };
    if (data.length) void writeScreenCache(STUDENT_PATHS_SCREEN_CACHE_KEY, data);
    return data;
  };

  if (opts?.refresh) {
    try {
      const rows = await runRows();
      return { rows, ok: true };
    } catch {
      return { rows: getCachedStudentLearningPaths() ?? [], ok: false };
    }
  }

  const promise = runRows().finally(() => {
    pathsInflight = null;
  });
  pathsInflight = promise;
  try {
    const rows = await promise;
    return { rows, ok: true };
  } catch {
    return { rows: getCachedStudentLearningPaths() ?? [], ok: false };
  }
}

/** Channel fallback when primary learning-paths API hard-fails (desktop does not use this). */
export async function fetchStudentLearningPathsChannelFallback(): Promise<StudentPathBrowseRow[]> {
  const [lpRes, ottRes] = await Promise.all([
    apiFetch('/api/student/vishwam-edu-content?channel=learning_path'),
    apiFetch('/api/student/vishwam-edu-content?channel=ott'),
  ]);
  // Both sources failed: that is an outage, not "no products licensed" — and must not be cached (HUI-100).
  if (!lpRes.ok && !ottRes.ok) throw loadFailed(lpRes, 'your programs');
  const lp = lpRes.ok
    ? unwrapApiRows<StudentLearningPathRow>(lpRes.data).map(mapStudentLearningRow)
    : [];
  const ott = ottRes.ok
    ? unwrapApiRows<StudentLearningPathRow>(ottRes.data).map(mapStudentLearningRow)
    : [];
  const seen = new Set<string>();
  const merged: StudentPathBrowseRow[] = [];
  for (const row of [...lp, ...ott]) {
    const id = String(row._id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(row);
  }
  const data = sortLearningPathContentRows(merged);
  pathsMem = { at: Date.now(), data };
  if (data.length) void writeScreenCache(STUDENT_PATHS_SCREEN_CACHE_KEY, data);
  return data;
}

/** Licensed learning-path + OTT rows for student My Programs browse. */
export async function fetchStudentLearningPaths(opts?: {
  refresh?: boolean;
}): Promise<StudentPathBrowseRow[]> {
  const primary = await fetchStudentLearningPathRows(opts);
  if (primary.ok) return primary.rows;
  return fetchStudentLearningPathsChannelFallback();
}

export function getStudentFirstName(fullName?: string): string {
  const trimmed = String(fullName || 'Student').trim();
  return trimmed.split(/\s+/)[0] || 'Student';
}
