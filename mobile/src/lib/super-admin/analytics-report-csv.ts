import {
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
  type SchoolsOttUsageAnalytics,
} from '@/src/lib/super-admin/school-ott-analytics';

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvEscape).join(',');
}

export function slugifyReportName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'school'
  );
}

/** All schools summary — one row per school. */
export function buildSchoolsBreakdownCsv(
  analytics: SchoolsOttUsageAnalytics,
  schools: SchoolOttUsageRow[],
): string {
  const monthLabel = formatMonthKey(analytics.monthKey);
  const lines: string[] = [
    csvRow(['Viswam LMS — OTT school breakdown']),
    csvRow(['Report period', monthLabel, analytics.monthKey]),
    csvRow(['Generated', new Date().toISOString()]),
    '',
    csvRow([
      'School',
      'Month',
      'Downloaded this month',
      'Month downloads (files)',
      'Download quota used',
      'Quota cap (GB)',
      'Total streams',
      'Watch time (minutes)',
      'All-time downloads',
      'All-time download count',
    ]),
  ];

  for (const row of schools) {
    const quotaLabel =
      row.downloadQuotaGB && row.downloadQuotaGB > 0
        ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB).label
        : '';
    lines.push(
      csvRow([
        row.schoolName,
        monthLabel,
        formatDataSize(row.monthBytes),
        row.monthDownloads,
        quotaLabel,
        row.downloadQuotaGB && row.downloadQuotaGB > 0 ? row.downloadQuotaGB : '',
        row.totalStreams,
        row.watchMinutes,
        formatDataSize(row.totalBytes),
        row.totalDownloads,
      ]),
    );
  }

  const platform = analytics.platform;
  if (platform) {
    lines.push('');
    lines.push(csvRow(['Platform totals']));
    lines.push(
      csvRow([
        'All schools',
        monthLabel,
        formatDataSize(platform.monthBytes),
        platform.monthDownloads,
        platform.totalStreams,
        platform.totalWatchMinutes,
        formatDataSize(platform.totalBytes),
        platform.totalDownloads,
      ]),
    );
  }

  return `${lines.join('\n')}\n`;
}

function formatWhen(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return '';
  }
}

/** Full per-school report — summary plus video-level downloads and streams. */
export function buildSchoolDetailReportCsv(detail: SchoolOttUsageDetail): string {
  const monthLabel = formatMonthKey(detail.monthKey);
  const { summary: s } = detail;
  const lines: string[] = [
    csvRow(['Viswam LMS — OTT school report']),
    csvRow(['School', detail.schoolName]),
    csvRow(['Report period', monthLabel, detail.monthKey]),
    csvRow(['Generated', new Date().toISOString()]),
    '',
    csvRow(['Summary']),
    csvRow(['Metric', 'Value']),
    csvRow(['Downloaded this month', formatDataSize(s.monthBytes)]),
    csvRow(['Month downloads (files)', s.monthDownloads]),
    csvRow(['Unique downloaded videos', s.uniqueDownloadedVideos]),
    csvRow(['Total stream views', s.totalStreams]),
    csvRow(['Unique streamed videos', s.uniqueStreamedVideos]),
    csvRow(['Watch time (minutes)', s.watchMinutes]),
    csvRow(['All-time downloads', formatDataSize(s.totalBytes)]),
    csvRow(['All-time download count', s.totalDownloads]),
    '',
  ];

  if (detail.quota) {
    const q = detail.quota;
    const used = q.schoolBytesUsed ?? s.monthBytes;
    const cap = q.schoolMonthlyDownloadGB;
    lines.push(csvRow(['Download quota']));
    lines.push(csvRow(['Downloads enabled', q.downloadsEnabled === false ? 'No' : 'Yes']));
    lines.push(csvRow(['Quota used', formatDataSize(used)]));
    if (cap && cap > 0) {
      lines.push(csvRow(['Monthly quota cap (GB)', cap]));
      lines.push(csvRow(['Quota used %', formatQuotaUsage(used, cap).percent]));
    }
    lines.push('');
  }

  const usersWithDownloads = (detail.users || []).filter(
    (u) => u.monthBytes > 0 || u.allTimeBytes > 0,
  );
  if (usersWithDownloads.length) {
    lines.push(csvRow(['User download usage']));
    lines.push(
      csvRow([
        'Name',
        'Role',
        'Email',
        'Month downloads',
        'Month data',
        'All-time downloads',
        'All-time data',
      ]),
    );
    for (const u of usersWithDownloads) {
      lines.push(
        csvRow([
          u.name,
          u.role,
          u.email,
          u.monthDownloadCount,
          formatDataSize(u.monthBytes),
          u.allTimeDownloadCount,
          formatDataSize(u.allTimeBytes),
        ]),
      );
    }
    lines.push('');
  }

  lines.push(
    csvRow(['Downloaded videos']),
    csvRow([
      'Video title',
      'Content ID',
      'Month downloads',
      'Month data',
      'All-time downloads',
      'All-time data',
      'Last downloaded',
    ]),
  );

  for (const v of detail.downloadedVideos) {
    lines.push(
      csvRow([
        v.title,
        v.contentId,
        v.monthDownloadCount,
        formatDataSize(v.monthBytes),
        v.downloadCount,
        formatDataSize(v.totalBytes),
        formatWhen(v.lastDownloadedAt),
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(['Streamed videos']));
  lines.push(csvRow(['Video title', 'Content ID', 'Stream views', 'Last streamed']));

  for (const v of detail.streamedVideos) {
    lines.push(
      csvRow([v.title, v.contentId, v.streamViews, formatWhen(v.lastStreamedAt)]),
    );
  }

  return `${lines.join('\n')}\n`;
}
