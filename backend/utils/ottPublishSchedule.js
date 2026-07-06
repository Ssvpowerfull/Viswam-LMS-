const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export const DEFAULT_OTT_TIMEZONE = 'Asia/Kolkata';

const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function parseTimeToMinutes(timeStr) {
  const raw = String(timeStr || '').trim();
  if (!TIME_RE.test(raw)) return null;
  const [h, m] = raw.split(':').map(Number);
  return h * 60 + m;
}

export function getDatePartsInTimeZone(date, timeZone = DEFAULT_OTT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const hour = parseInt(map.hour, 10);
  const minute = parseInt(map.minute, 10);

  return {
    year: parseInt(map.year, 10),
    month: parseInt(map.month, 10),
    day: parseInt(map.day, 10),
    dayOfWeek: WEEKDAY_MAP[map.weekday] ?? 0,
    minutesOfDay: hour * 60 + minute,
  };
}

function calendarDateKey(parts) {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function isWithinDateRange(parts, effectiveFrom, effectiveUntil, timeZone) {
  const nowKey = calendarDateKey(parts);
  if (effectiveFrom) {
    const fromParts = getDatePartsInTimeZone(new Date(effectiveFrom), timeZone);
    if (nowKey < calendarDateKey(fromParts)) return false;
  }
  if (effectiveUntil) {
    const untilParts = getDatePartsInTimeZone(new Date(effectiveUntil), timeZone);
    if (nowKey > calendarDateKey(untilParts)) return false;
  }
  return true;
}

function isWeeklyWindowActive(w, now) {
  const tz = w.timezone || DEFAULT_OTT_TIMEZONE;
  const parts = getDatePartsInTimeZone(now, tz);
  if (!isWithinDateRange(parts, w.effectiveFrom, w.effectiveUntil, tz)) return false;
  if (!Array.isArray(w.daysOfWeek) || !w.daysOfWeek.includes(parts.dayOfWeek)) return false;

  const start = parseTimeToMinutes(w.startTime);
  const end = parseTimeToMinutes(w.endTime);
  if (start === null || end === null) return true;
  if (start === end) return true;
  if (start < end) {
    return parts.minutesOfDay >= start && parts.minutesOfDay < end;
  }
  // Overnight window (e.g. 22:00–06:00)
  return parts.minutesOfDay >= start || parts.minutesOfDay < end;
}

export function normalizePublishScheduleInput(raw) {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return { mode: 'immediate' };

  const mode = ['immediate', 'once', 'weekly'].includes(raw.mode) ? raw.mode : 'immediate';
  if (mode === 'immediate') return { mode: 'immediate' };

  if (mode === 'once') {
    const publishAt = raw.publishAt ? new Date(raw.publishAt) : null;
    const unpublishAt = raw.unpublishAt ? new Date(raw.unpublishAt) : null;
    if (!publishAt || Number.isNaN(publishAt.getTime())) {
      throw new Error('publishAt is required for one-time schedule');
    }
    if (unpublishAt && Number.isNaN(unpublishAt.getTime())) {
      throw new Error('Invalid unpublishAt date');
    }
    if (unpublishAt && unpublishAt <= publishAt) {
      throw new Error('Hide-after time must be after go-live time');
    }
    return {
      mode: 'once',
      publishAt,
      unpublishAt: unpublishAt && !Number.isNaN(unpublishAt.getTime()) ? unpublishAt : undefined,
    };
  }

  const w = raw.weekly;
  if (!w || typeof w !== 'object') {
    throw new Error('weekly schedule details are required');
  }

  const daysOfWeek = Array.isArray(w.daysOfWeek)
    ? [...new Set(w.daysOfWeek.map((d) => Number(d)).filter((d) => Number.isFinite(d) && d >= 0 && d <= 6))]
    : [];
  const startTime = String(w.startTime || '').trim();
  const endTime = String(w.endTime || '').trim();
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);

  if (!daysOfWeek.length) {
    throw new Error('Select at least one day for weekly schedule');
  }
  if (start === null || end === null) {
    throw new Error('Weekly start and end times must be HH:mm (24h)');
  }
  if (start === end) {
    throw new Error('Weekly end time must differ from start time');
  }

  const effectiveFrom = w.effectiveFrom ? new Date(w.effectiveFrom) : undefined;
  const effectiveUntil = w.effectiveUntil ? new Date(w.effectiveUntil) : undefined;
  if (effectiveFrom && Number.isNaN(effectiveFrom.getTime())) {
    throw new Error('Invalid effectiveFrom date');
  }
  if (effectiveUntil && Number.isNaN(effectiveUntil.getTime())) {
    throw new Error('Invalid effectiveUntil date');
  }
  if (effectiveFrom && effectiveUntil && effectiveUntil < effectiveFrom) {
    throw new Error('Active-until date must be on or after active-from date');
  }

  return {
    mode: 'weekly',
    weekly: {
      daysOfWeek: daysOfWeek.sort((a, b) => a - b),
      startTime,
      endTime,
      effectiveFrom,
      effectiveUntil,
      timezone: String(w.timezone || DEFAULT_OTT_TIMEZONE).trim() || DEFAULT_OTT_TIMEZONE,
    },
  };
}

export function isOttContentVisibleNow(content, now = new Date()) {
  const schedule = content?.publishSchedule;
  if (!schedule || schedule.mode === 'immediate' || !schedule.mode) return true;

  if (schedule.mode === 'once') {
    if (schedule.publishAt && now < new Date(schedule.publishAt)) return false;
    if (schedule.unpublishAt && now > new Date(schedule.unpublishAt)) return false;
    return true;
  }

  if (schedule.mode === 'weekly') {
    const w = schedule.weekly;
    if (!w) return true;
    return isWeeklyWindowActive(w, now);
  }

  return true;
}

export function getOttPublishState(content, now = new Date()) {
  const schedule = content?.publishSchedule;
  const isVisibleNow = isOttContentVisibleNow(content, now);

  if (!schedule || schedule.mode === 'immediate' || !schedule.mode) {
    return { isVisibleNow: true, status: 'live', nextVisibleAt: null };
  }

  if (isVisibleNow) {
    return { isVisibleNow: true, status: 'live', nextVisibleAt: null };
  }

  if (schedule.mode === 'once') {
    if (schedule.unpublishAt && now > new Date(schedule.unpublishAt)) {
      return { isVisibleNow: false, status: 'expired', nextVisibleAt: null };
    }
    if (schedule.publishAt && now < new Date(schedule.publishAt)) {
      return {
        isVisibleNow: false,
        status: 'scheduled',
        nextVisibleAt: new Date(schedule.publishAt).toISOString(),
      };
    }
    return { isVisibleNow: false, status: 'hidden', nextVisibleAt: null };
  }

  if (schedule.mode === 'weekly') {
    const w = schedule.weekly;
    const tz = w?.timezone || DEFAULT_OTT_TIMEZONE;
    const parts = getDatePartsInTimeZone(now, tz);
    if (w?.effectiveUntil) {
      const untilParts = getDatePartsInTimeZone(new Date(w.effectiveUntil), tz);
      if (calendarDateKey(parts) > calendarDateKey(untilParts)) {
        return { isVisibleNow: false, status: 'expired', nextVisibleAt: null };
      }
    }
    const next = computeNextWeeklyVisibleAt(schedule, now);
    return {
      isVisibleNow: false,
      status: 'scheduled',
      nextVisibleAt: next ? next.toISOString() : null,
    };
  }

  return { isVisibleNow: false, status: 'hidden', nextVisibleAt: null };
}

function computeNextWeeklyVisibleAt(schedule, from) {
  const w = schedule?.weekly;
  if (!w?.daysOfWeek?.length) return null;
  const start = parseTimeToMinutes(w.startTime);
  if (start === null) return null;

  const tz = w.timezone || DEFAULT_OTT_TIMEZONE;
  const cursor = new Date(from.getTime());

  for (let i = 0; i < 21; i += 1) {
    const probe = new Date(cursor.getTime() + i * 24 * 60 * 60 * 1000);
    const parts = getDatePartsInTimeZone(probe, tz);
    if (!isWithinDateRange(parts, w.effectiveFrom, w.effectiveUntil, tz)) continue;
    if (!w.daysOfWeek.includes(parts.dayOfWeek)) continue;

    const candidate = new Date(probe);
    if (i === 0 && parts.minutesOfDay >= start) continue;

    return candidate;
  }
  return null;
}

export function attachOttPublishState(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    if (row?.contentChannel !== 'ott') return row;
    return { ...row, publishState: getOttPublishState(row) };
  });
}

export function filterOttByPublishSchedule(contents, now = new Date()) {
  if (!Array.isArray(contents)) return [];
  return contents.filter((row) => {
    if (row?.contentChannel !== 'ott') return true;
    return isOttContentVisibleNow(row, now);
  });
}
