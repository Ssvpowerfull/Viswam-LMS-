import { apiFetch } from './api';

export type DashboardBootstrap = {
  success?: boolean;
  user?: Record<string, unknown>;
  subjects?: Array<Record<string, unknown>>;
  stats?: {
    subjectCount?: number;
    totalContent?: number;
    quizCount?: number;
  };
  studyStreak?: { count?: number; message?: string } | null;
};

export async function fetchDashboardBootstrap(): Promise<DashboardBootstrap | null> {
  const res = await apiFetch<DashboardBootstrap>('/api/student/dashboard-bootstrap');
  return res.ok && res.data?.success !== false ? res.data : null;
}

export async function fetchLearningPathVideos(): Promise<unknown[]> {
  const res = await apiFetch<{ data?: unknown[] }>(
    '/api/student/asli-prep-content?type=Video&channel=learning_path',
  );
  if (!res.ok) return [];
  return Array.isArray(res.data?.data) ? res.data.data : [];
}
