import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from './api';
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

export function getStudentFirstName(fullName?: string): string {
  const trimmed = String(fullName || 'Student').trim();
  return trimmed.split(/\s+/)[0] || 'Student';
}
