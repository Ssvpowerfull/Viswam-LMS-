// Phone version of client/src/lib/ott-publish-schedule.ts: same payload the server expects.
// Dates come from the calendar picker (YYYY-MM-DD); times are typed as HH:MM (24 h, IST device time).
export type OttPublishMode = 'immediate' | 'once' | 'weekly';

export type OttPublishScheduleForm = {
  mode: OttPublishMode;
  publishDate: string;
  publishTime: string;
  unpublishDate: string;
  unpublishTime: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  effectiveUntil: string;
};

export const OTT_WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const OTT_PUBLISH_MODE_OPTIONS: { value: OttPublishMode; label: string }[] = [
  { value: 'immediate', label: 'Immediate — visible as soon as uploaded' },
  { value: 'once', label: 'One-time — specific date & time window' },
  { value: 'weekly', label: 'Weekly — repeat on selected days' },
];

export const DEFAULT_OTT_PUBLISH_FORM: OttPublishScheduleForm = {
  mode: 'immediate',
  publishDate: '',
  publishTime: '09:00',
  unpublishDate: '',
  unpublishTime: '23:59',
  daysOfWeek: [],
  startTime: '09:00',
  endTime: '10:30',
  effectiveFrom: '',
  effectiveUntil: '',
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function localIso(date: string, time: string): string | undefined {
  if (!DATE_RE.test(date) || !TIME_RE.test(time)) return undefined;
  const d = new Date(`${date}T${time}:00`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function validatePublishScheduleForm(form: OttPublishScheduleForm): string | null {
  if (form.mode === 'once') {
    if (!form.publishDate) return 'Pick the go-live date';
    if (!TIME_RE.test(form.publishTime)) return 'Go-live time must be HH:MM, e.g. 09:30';
    if (form.unpublishDate) {
      if (!TIME_RE.test(form.unpublishTime)) return 'Hide time must be HH:MM, e.g. 18:00';
      const start = localIso(form.publishDate, form.publishTime);
      const end = localIso(form.unpublishDate, form.unpublishTime);
      if (start && end && end <= start) return 'Hide time must be after go-live time';
    }
  }
  if (form.mode === 'weekly') {
    if (!form.daysOfWeek.length) return 'Select at least one day for weekly schedule';
    if (!TIME_RE.test(form.startTime) || !TIME_RE.test(form.endTime)) {
      return 'Weekly start and end times must be HH:MM, e.g. 09:00';
    }
    if (form.startTime === form.endTime) return 'End time must differ from start time';
  }
  return null;
}

export function buildPublishSchedulePayload(form: OttPublishScheduleForm) {
  if (form.mode === 'immediate') return { mode: 'immediate' as const };
  if (form.mode === 'once') {
    return {
      mode: 'once' as const,
      publishAt: localIso(form.publishDate, form.publishTime),
      unpublishAt: form.unpublishDate ? localIso(form.unpublishDate, form.unpublishTime) : undefined,
    };
  }
  return {
    mode: 'weekly' as const,
    weekly: {
      daysOfWeek: [...form.daysOfWeek].sort((a, b) => a - b),
      startTime: form.startTime,
      endTime: form.endTime,
      effectiveFrom: form.effectiveFrom ? localIso(form.effectiveFrom, '00:00') : undefined,
      effectiveUntil: form.effectiveUntil
        ? new Date(`${form.effectiveUntil}T23:59:59`).toISOString()
        : undefined,
      timezone: 'Asia/Kolkata',
    },
  };
}
