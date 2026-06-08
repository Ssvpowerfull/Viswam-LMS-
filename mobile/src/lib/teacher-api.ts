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
