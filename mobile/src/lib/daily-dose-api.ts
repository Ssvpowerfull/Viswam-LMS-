import { loadFailed } from '@/src/lib/http-error';
import { apiFetch, unwrapApiData } from '@/src/lib/api';

export type DailyDoseDetailField = {
  label: string;
  details: string;
};

export type DailyDoseEntry = {
  id: string;
  type: 'word' | 'question';
  publishDate: string;
  heading?: string;
  word?: string;
  detailFields?: DailyDoseDetailField[];
  question?: string;
  answer?: string;
  thinkSeconds?: number;
  isActive: boolean;
  secondsUntilNext?: number;
  slotEndsAt?: string | null;
};

export type TodayDailyDose = {
  publishDate: string;
  word: DailyDoseEntry | null;
  question: (DailyDoseEntry & { answer?: string }) | null;
  secondsUntilNext?: number;
  nextRotationAt?: string | null;
};

export async function fetchTodayDailyDose(opts?: {
  type?: 'word' | 'question';
  revealAnswer?: boolean;
}): Promise<TodayDailyDose | null> {
  const params = new URLSearchParams();
  if (opts?.type) params.set('type', opts.type);
  if (opts?.revealAnswer) params.set('reveal', '1');
  const qs = params.toString();
  const res = await apiFetch(`/api/daily-dose/today${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw loadFailed(res, 'Daily Dose');
  return unwrapApiData<TodayDailyDose>(res.data);
}

export async function listDailyDoseEntries(type?: 'word' | 'question'): Promise<DailyDoseEntry[]> {
  const params = type ? `?type=${encodeURIComponent(type)}` : '';
  const res = await apiFetch(`/api/super-admin/daily-dose${params}`);
  if (!res.ok) throw loadFailed(res, 'Daily Dose entries');
  return unwrapApiData<DailyDoseEntry[]>(res.data) ?? [];
}

export async function saveDailyDoseEntry(
  payload: Partial<DailyDoseEntry> & { type: 'word' | 'question'; publishDate: string },
): Promise<DailyDoseEntry | null> {
  const res = await apiFetch('/api/super-admin/daily-dose', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Could not save Daily Dose');
  return unwrapApiData<DailyDoseEntry>(res.data);
}

export async function deleteDailyDoseEntry(id: string): Promise<boolean> {
  const res = await apiFetch(`/api/super-admin/daily-dose/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.ok;
}

export const DAILY_DOSE_ADVANCE_DAYS = 15;

/** India calendar day, matching when a Daily Dose entry goes live. */
export function todayDateKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDoseDays(dateKey: string, days: number): string {
  const start = new Date(`${dateKey}T00:00:00+05:30`);
  start.setTime(start.getTime() + days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(start);
}
