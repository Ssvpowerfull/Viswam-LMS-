/** IST business-day helpers. Timestamps are stored/compared in UTC. */

export const IST_TIMEZONE = 'Asia/Kolkata';

export function formatIst(date = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

/** Start of the current IST calendar day, as a UTC Date. */
export function istDayStart(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const y = get('year');
  const m = get('month');
  const day = get('day');
  return new Date(Date.UTC(y, m - 1, day, 0, 0, 0) - 5.5 * 3600 * 1000);
}

export function istWeekStart(d = new Date()) {
  return new Date(istDayStart(d).getTime() - 6 * 86400000);
}

export function istMonthStart(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(d);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  return new Date(Date.UTC(y, m - 1, 1, 0, 0, 0) - 5.5 * 3600 * 1000);
}

export function parseDateRange({ from, to, period } = {}) {
  const now = new Date();
  if (from || to) {
    const start = from ? new Date(from) : istDayStart(now);
    const end = to ? new Date(to) : now;
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      const err = new Error('Invalid date range');
      err.status = 400;
      throw err;
    }
    const maxMs = 366 * 86400000;
    if (end - start > maxMs) {
      const err = new Error('Date range cannot exceed 366 days');
      err.status = 400;
      throw err;
    }
    return { start, end, period: 'custom', label: `${start.toISOString()} → ${end.toISOString()}` };
  }
  switch (String(period || 'today').toLowerCase()) {
    case 'live':
      return { start: new Date(now.getTime() - 90 * 1000), end: now, period: 'live', label: 'Live (90s window)' };
    case '7d':
    case 'last_7_days':
      return { start: istWeekStart(now), end: now, period: '7d', label: 'Last 7 days (IST)' };
    case '30d':
    case 'last_30_days':
      return {
        start: new Date(istDayStart(now).getTime() - 29 * 86400000),
        end: now,
        period: '30d',
        label: 'Last 30 days (IST)',
      };
    case 'today':
    default:
      return { start: istDayStart(now), end: now, period: 'today', label: 'Today (IST)' };
  }
}

export function metricMeta({ definition, source, freshness, periodLabel }) {
  return {
    definition,
    reportingPeriod: periodLabel,
    lastUpdatedAt: new Date().toISOString(),
    lastUpdatedAtIst: formatIst(),
    dataSourceCategory: source,
    freshness, // live | aggregated | delayed | unavailable
  };
}

export function unavailable(definition, reason = 'Not instrumented') {
  return {
    value: null,
    display: reason,
    ...metricMeta({
      definition,
      source: 'none',
      freshness: 'unavailable',
      periodLabel: 'n/a',
    }),
  };
}

export function measured(value, { definition, source, freshness, periodLabel }) {
  return {
    value,
    display: value === null || value === undefined ? 'Not available for this reporting period' : value,
    ...metricMeta({ definition, source, freshness, periodLabel }),
  };
}
