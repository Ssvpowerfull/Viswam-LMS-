import { apiFetch } from '@/src/lib/api';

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
    slots: TeacherProductSlot[];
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
    size?: number;
    duration?: number;
    thumbnailUrl?: string;
    classNumber?: string;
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

export async function fetchTeacherDashboard(): Promise<TeacherDashboardData | null> {
  const res = await apiFetch('/api/teacher/dashboard');
  if (!res.ok) return null;
  return unwrapData<TeacherDashboardData>(res.data);
}

export async function fetchTeacherLearningPaths(
  subjectId?: string,
): Promise<TeacherLearningSubject[]> {
  const q =
    subjectId && subjectId !== 'all'
      ? `?subject=${encodeURIComponent(subjectId)}`
      : '';
  const res = await apiFetch(`/api/teacher/learning-paths/content${q}`);
  if (!res.ok) return [];
  const rows = unwrapData<TeacherLearningSubject[]>(res.data);
  return Array.isArray(rows) ? rows : [];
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

function plainSubjectName(name: string) {
  return String(name || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
}

function normalizeSubjectToken(name: string): string {
  const raw = plainSubjectName(name).toLowerCase();
  if (!raw) return '';
  const alias: Record<string, string> = {
    maths: 'mathematics',
    math: 'mathematics',
    mathematics: 'mathematics',
    phy: 'physics',
    chem: 'chemistry',
    bio: 'biology',
  };
  const collapsed = raw.replace(/[^a-z0-9]+/g, ' ').trim();
  return alias[collapsed] || collapsed;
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
    if (classFilter !== 'all' && String(item.classNumber || '') !== classFilter) return false;
    if (subjectFilter !== 'all') {
      const sub = plainSubjectName(String(item.subjectName || '')).trim();
      const want = plainSubjectName(subjectFilter).trim();
      if (sub.toLowerCase() !== want.toLowerCase()) return false;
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
    if (classNum !== classFilter) {
      const items = subject.vishwamEduContent || [];
      if (!items.some((item) => String(item.classNumber || '').trim() === classFilter)) {
        return false;
      }
    }
  }
  if (subjectFilter !== 'all') {
    const want = normalizeSubjectToken(subjectFilter);
    const actual = normalizeSubjectToken(subject.name || '');
    if (actual !== want && !actual.includes(want) && !want.includes(actual)) return false;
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
