import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';

const formatterCache = new Map();

function dayFormatter(timeZone) {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/** Accepts an IANA zone, falls back to Asia/Kolkata when unusable. */
export function normalizeTimezone(timezone) {
  const tz = String(timezone || '').trim();
  if (!tz) return DEFAULT_MODULE_USAGE_TIMEZONE;
  try {
    dayFormatter(tz).format(new Date(0));
    return tz;
  } catch {
    return DEFAULT_MODULE_USAGE_TIMEZONE;
  }
}

/** YYYY-MM-DD for `date` as seen in `timezone`. */
export function dayKeyFor(date, timezone = DEFAULT_MODULE_USAGE_TIMEZONE) {
  // en-CA already formats as YYYY-MM-DD.
  return dayFormatter(normalizeTimezone(timezone)).format(new Date(date));
}

/** UTC offset (ms) of `timezone` at `date`, DST-aware. */
function zoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = {};
  for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) === 24 ? 0 : Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - date.getTime();
}

/** Instant of the next local midnight strictly after `date`. */
export function nextLocalMidnight(date, timezone = DEFAULT_MODULE_USAGE_TIMEZONE) {
  const tz = normalizeTimezone(timezone);
  const d = new Date(date);
  const offset = zoneOffsetMs(d, tz);
  const local = new Date(d.getTime() + offset);
  const nextLocalStart = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  let utc = nextLocalStart - offset;
  // Re-resolve once in case the offset changed across the boundary (DST).
  const corrected = nextLocalStart - zoneOffsetMs(new Date(utc), tz);
  if (corrected > d.getTime()) utc = corrected;
  return new Date(utc);
}

/**
 * Split `[from, to)` into per-local-day chunks so a session that runs across
 * midnight is credited to the correct dayKey records.
 *
 * Returns `[{ dayKey, seconds, from, to }]` with integer seconds that always
 * sum back to `totalSeconds` (the caller's bounded credit).
 */
export function splitIntervalByDay(from, to, timezone = DEFAULT_MODULE_USAGE_TIMEZONE, totalSeconds) {
  const tz = normalizeTimezone(timezone);
  const start = new Date(from);
  const end = new Date(to);
  const spanMs = end.getTime() - start.getTime();
  const credit = Math.max(0, Math.round(Number(totalSeconds ?? spanMs / 1000)));
  if (credit <= 0) return [];

  const segments = [];
  let cursor = start;
  // Guard against pathological ranges; heartbeats are bounded anyway.
  for (let guard = 0; guard < 400 && cursor < end; guard += 1) {
    const midnight = nextLocalMidnight(cursor, tz);
    const segEnd = midnight < end ? midnight : end;
    segments.push({ dayKey: dayKeyFor(cursor, tz), from: cursor, to: segEnd, ms: segEnd - cursor });
    cursor = segEnd;
  }

  if (!segments.length || spanMs <= 0) {
    return [{ dayKey: dayKeyFor(end, tz), seconds: credit, from: start, to: end }];
  }

  // Distribute the (possibly clamped) credit proportionally; last chunk absorbs
  // rounding so the parts always add back up to `credit`.
  let assigned = 0;
  const out = segments.map((seg, i) => {
    const isLast = i === segments.length - 1;
    const seconds = isLast
      ? credit - assigned
      : Math.min(credit - assigned, Math.floor((seg.ms / spanMs) * credit));
    assigned += seconds;
    return { dayKey: seg.dayKey, seconds, from: seg.from, to: seg.to };
  });
  return out.filter((s) => s.seconds > 0);
}

/** "3h 00m" / "1h 35m" / "45m" / "12s". */
export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${secs}s`;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(value) {
  return DAY_KEY_RE.test(String(value || ''));
}

/** Clamp a client-supplied range; defaults to today in `timezone`. */
export function resolveDayRange(from, to, timezone = DEFAULT_MODULE_USAGE_TIMEZONE) {
  const tz = normalizeTimezone(timezone);
  const today = dayKeyFor(new Date(), tz);
  const start = isDayKey(from) ? String(from) : today;
  const end = isDayKey(to) ? String(to) : start;
  return start <= end ? { from: start, to: end, timezone: tz } : { from: end, to: start, timezone: tz };
}
