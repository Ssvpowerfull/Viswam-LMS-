import { loadFailed } from '@/src/lib/http-error';
import { apiFetch } from '@/src/lib/api';
import { subjectNameMatchesFilter, classFilterValuesMatch } from '@/src/lib/subject-names';
import { clearScreenCache, readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';

export type TeacherProductSlot = {
  classNumber: string;
  label: string;
  subjects: string[];
  tag: 'subjects' | 'categories';
};

export type TeacherProductScope = {
  teacherId: string;
  products: {
    productCode: string;
    productName: string;
    structureType: 'class_based' | 'level_based';
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
    slots: TeacherProductSlot[];
  }[];
  /** Live active products - used to filter 21st Century Skills. */
  catalogProducts?: {
    productCode: string;
    productName: string;
    structureType?: string;
    productGroup?: string;
    openAccess?: boolean;
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
  }[];
};

export type TeacherLearningSubject = {
  _id: string;
  name: string;
  classNumber?: string;
  productCode?: string;
  vishwamEduContent?: Array<{
    _id: string;
    title?: string;
    fileUrl?: string;
    fileUrls?: string[];
    youtubeUrl?: string;
    type?: string;
    contentType?: string;
    contentChannel?: string;
    chapter?: string;
    module?: string;
    size?: number;
    duration?: number;
    thumbnailUrl?: string;
    classNumber?: string;
    catalogOrder?: number;
    createdAt?: string;
    topic?: string;
    pathTopicFolderId?: string;
    productCode?: string;
  }>;
};

export type TeacherDashboardData = {
  stats?: {
    totalStudents: number;
    totalClasses: number;
    totalVideos: number;
    averagePerformance: number;
  };
  productScope?: TeacherProductScope | null;
  assignedClasses?: Array<{
    id: string;
    name: string;
    classNumber?: string;
    section?: string;
    subject?: string;
    schedule?: string;
    room?: string;
    studentCount?: number;
  }>;
  teacherEmail?: string;
};

function unwrapData<T>(payload: unknown): T | null {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data?: T }).data ?? null;
  }
  return (payload as T) ?? null;
}

const TEACHER_CONTENT_CACHE_TTL_MS = 90_000;
const TEACHER_LEARNING_PATHS_SCREEN_CACHE_KEY = 'teacher-learning-paths';
const TEACHER_DASHBOARD_SCREEN_CACHE_KEY = 'teacher-dashboard';

type CacheEntry<T> = { at: number; data: T };

let dashboardCache: CacheEntry<TeacherDashboardData | null> | null = null;
const learningPathsCache = new Map<string, CacheEntry<TeacherLearningSubject[]>>();
let dashboardInflight: Promise<TeacherDashboardData | null> | null = null;
const learningPathsInflight = new Map<string, Promise<TeacherLearningSubject[]>>();

function learningPathsCacheKey(subjectId?: string): string {
  return subjectId && subjectId !== 'all' ? String(subjectId) : '__all__';
}

export async function invalidateTeacherContentCache(): Promise<void> {
  dashboardCache = null;
  learningPathsCache.clear();
  dashboardInflight = null;
  learningPathsInflight.clear();
  await Promise.all([
    clearScreenCache(TEACHER_LEARNING_PATHS_SCREEN_CACHE_KEY),
    clearScreenCache(TEACHER_DASHBOARD_SCREEN_CACHE_KEY),
  ]);
}

/** Restore last known dashboard so My Programs paints before the network responds. */
export async function hydrateTeacherDashboardFromScreenCache(): Promise<TeacherDashboardData | null> {
  const mem = getCachedTeacherDashboard();
  if (mem !== undefined) return mem;
  const persisted = await readScreenCache<TeacherDashboardData>(TEACHER_DASHBOARD_SCREEN_CACHE_KEY);
  if (!persisted?.productScope) return null;
  dashboardCache = { at: Date.now(), data: persisted };
  return persisted;
}

export function getCachedTeacherDashboard(): TeacherDashboardData | null | undefined {
  const hit = dashboardCache;
  if (hit && Date.now() - hit.at < TEACHER_CONTENT_CACHE_TTL_MS) return hit.data;
  return undefined;
}

export function getCachedTeacherLearningPaths(subjectId?: string): TeacherLearningSubject[] | undefined {
  const hit = learningPathsCache.get(learningPathsCacheKey(subjectId));
  if (hit && Date.now() - hit.at < TEACHER_CONTENT_CACHE_TTL_MS) return hit.data;
  return undefined;
}

export async function hydrateTeacherLearningPathsFromScreenCache(): Promise<TeacherLearningSubject[] | null> {
  const persisted = await readScreenCache<TeacherLearningSubject[]>(TEACHER_LEARNING_PATHS_SCREEN_CACHE_KEY);
  if (!persisted?.length) return null;
  learningPathsCache.set(learningPathsCacheKey(), { at: Date.now(), data: persisted });
  return persisted;
}

export async function fetchTeacherDashboard(opts?: { refresh?: boolean }): Promise<TeacherDashboardData | null> {
  if (!opts?.refresh) {
    const cached = getCachedTeacherDashboard();
    if (cached !== undefined) return cached;
    if (dashboardInflight) return dashboardInflight;
  }

  const run = async () => {
    const res = await apiFetch('/api/teacher/dashboard');
    if (!res.ok) return null;
    const data = unwrapData<TeacherDashboardData>(res.data);
    dashboardCache = { at: Date.now(), data };
    if (data?.productScope) {
      void writeScreenCache(TEACHER_DASHBOARD_SCREEN_CACHE_KEY, data);
    }
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    dashboardInflight = null;
  });
  dashboardInflight = promise;
  return promise;
}

// shortcut: only callers passing strict see failures (HUI-061); the rest still read failure as []; switch them when their screens get error states.
export async function fetchTeacherLearningPaths(
  subjectId?: string,
  opts?: { refresh?: boolean; strict?: boolean },
): Promise<TeacherLearningSubject[]> {
  const key = learningPathsCacheKey(subjectId);
  if (!opts?.refresh) {
    const cached = getCachedTeacherLearningPaths(subjectId);
    if (cached !== undefined) return cached;
    const inflight = learningPathsInflight.get(key);
    // a non-strict in-flight request would turn a failure into []
    if (inflight && !opts?.strict) return inflight;
  }

  const run = async () => {
    const q =
      subjectId && subjectId !== 'all'
        ? `?subject=${encodeURIComponent(subjectId)}`
        : '';
    const res = await apiFetch(`/api/teacher/learning-paths/content${q}`);
    if (!res.ok) {
      if (opts?.strict) throw loadFailed(res, 'learning materials');
      return [];
    }
    const rows = unwrapData<TeacherLearningSubject[]>(res.data);
    const data = Array.isArray(rows) ? rows : [];
    learningPathsCache.set(key, { at: Date.now(), data });
    if (key === '__all__' && data.length) {
      void writeScreenCache(TEACHER_LEARNING_PATHS_SCREEN_CACHE_KEY, data);
    }
    return data;
  };

  // strict requests stay out of the shared in-flight map so non-strict callers never receive a rejection
  if (opts?.refresh || opts?.strict) return run();

  const promise = run().finally(() => {
    learningPathsInflight.delete(key);
  });
  learningPathsInflight.set(key, promise);
  return promise;
}

export function normalizeTeacherProductCode(code?: string | null): string {
  return String(code || '').trim().toUpperCase();
}

export function teacherProductsForFilter(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
) {
  const all = productScope?.products || [];
  if (selectedProduct === 'all') return all;
  const want = normalizeTeacherProductCode(selectedProduct);
  return all.filter((p) => normalizeTeacherProductCode(p.productCode) === want);
}

export function teacherClassOptionsFromScope(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
): string[] {
  const set = new Set<string>();
  for (const product of teacherProductsForFilter(productScope, selectedProduct)) {
    for (const slot of product.slots || []) {
      if (slot.classNumber) set.add(String(slot.classNumber));
    }
  }
  return [...set].sort((a, b) => {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

export function teacherSubjectOptionsFromScope(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
  classFilter: string,
): string[] {
  const set = new Set<string>();
  for (const product of teacherProductsForFilter(productScope, selectedProduct)) {
    for (const slot of product.slots || []) {
      if (classFilter !== 'all' && String(slot.classNumber) !== classFilter) continue;
      for (const name of slot.subjects || []) {
        const trimmed = String(name || '').trim();
        if (trimmed) set.add(trimmed);
      }
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function teacherPeriodMatchesFilters(
  period: { contents?: Array<{ classNumber?: string; subjectName?: string }> },
  classFilter: string,
  subjectFilter: string,
): boolean {
  const contents = period.contents || [];
  if (!contents.length) return false;
  if (classFilter === 'all' && subjectFilter === 'all') return true;
  return contents.some((item) => {
    if (classFilter !== 'all' && !classFilterValuesMatch(String(item.classNumber || ''), classFilter)) {
      return false;
    }
    if (subjectFilter !== 'all' && !subjectNameMatchesFilter(String(item.subjectName || ''), subjectFilter)) {
      return false;
    }
    return true;
  });
}

export function teacherContentMatchesFilters(
  subject: TeacherLearningSubject,
  classFilter: string,
  subjectFilter: string,
): boolean {
  if (classFilter !== 'all') {
    const classNum = String(subject.classNumber || '').trim();
    if (classNum && !classFilterValuesMatch(classNum, classFilter)) {
      const items = subject.vishwamEduContent || [];
      if (!items.some((item) => classFilterValuesMatch(String(item.classNumber || ''), classFilter))) {
        return false;
      }
    } else if (!classNum) {
      const items = subject.vishwamEduContent || [];
      if (!items.some((item) => classFilterValuesMatch(String(item.classNumber || ''), classFilter))) {
        return false;
      }
    }
  }
  if (subjectFilter !== 'all' && !subjectNameMatchesFilter(subject.name || '', subjectFilter)) {
    return false;
  }
  return true;
}

export type TeacherCalendarEvent = {
  id?: string;
  title?: string;
  startDate?: string;
  endDate?: string;
  subject?: string;
  classNumber?: string;
};

export async function fetchTeacherCalendarEvents(month: string): Promise<TeacherCalendarEvent[]> {
  const res = await apiFetch(
    `/api/teacher/calendar/events?month=${encodeURIComponent(month)}`,
  );
  if (!res.ok) return [];
  const rows = unwrapData<TeacherCalendarEvent[]>(res.data);
  return Array.isArray(rows) ? rows : Array.isArray(res.data) ? (res.data as TeacherCalendarEvent[]) : [];
}
