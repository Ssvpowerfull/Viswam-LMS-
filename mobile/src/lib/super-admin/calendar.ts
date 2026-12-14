import { loadFailed } from '@/src/lib/http-error';
import { saFetch } from './fetch';

export type CalendarEvent = {
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
  type?: string;
  description?: string;
};

export async function fetchCalendarEvents(month: string, schoolId?: string): Promise<CalendarEvent[]> {
  const params = new URLSearchParams({ month });
  if (schoolId) params.set('schoolId', schoolId);
  const res = await saFetch<CalendarEvent[]>(`/api/super-admin/calendar/events?${params}`);
  // a failed read must not read as "No events this month" (HUI-092)
  if (!res.ok) throw loadFailed(res, 'calendar events');
  if (!Array.isArray(res.data)) return [];
  return res.data.map((e) => ({
    ...e,
    id: String(e.id || (e as { _id?: string })._id || ''),
  }));
}

export async function createCalendarEvent(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  message?: string;
}> {
  const res = await saFetch('/api/super-admin/calendar/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}
