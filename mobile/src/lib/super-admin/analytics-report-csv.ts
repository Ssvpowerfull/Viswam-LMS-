import {
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
  type SchoolOttUserUsageRow,
  type SchoolOttWatchLogRow,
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

/** All schools summary - one row per school. */
export function buildSchoolsBreakdownCsv(
  analytics: SchoolsOttUsageAnalytics,
  schools: SchoolOttUsageRow[],
): string {
  const monthLabel = formatMonthKey(analytics.monthKey);
  const lines: string[] = [
    csvRow(['Viswam LMS - OTT school breakdown']),
    csvRow(['Report period', monthLabel, analytics.monthKey]),
    csvRow(['Generated', new Date().toISOString()]),
    '',
    csvRow([
      'School',
      'Products Access',
      'Month',
      'Downloaded GB',
      'No. of days active (>10 min)',
      'No. of videos downloaded',
      'No. of videos streamed',
      'Downloads in report month',
      'Total stream views',
      'Watch time (minutes)',
      'MAU',
      'WAU',
      'DAU',
      'All-time download GB',
      'Download quota used',
      'Quota cap (GB)',
    ]),
  ];

  for (const row of schools) {
    const quotaLabel =
      row.downloadQuotaGB && row.downloadQuotaGB > 0
        ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB, {
            mode: 'schoolTotal',
            peakPercent: row.quotaUsedPercent,
          }).label
        : '';
    lines.push(
      csvRow([
        row.schoolName,
        (row.products || []).join(', '),
        monthLabel,
        row.monthGB ?? Number((row.monthBytes / 1024 ** 3).toFixed(2)),
        row.daysActiveOver10Min ?? 0,
        row.videosDownloaded ?? 0,
        row.videosStreamed ?? 0,
        row.monthDownloads,
        row.totalStreams,
        row.watchMinutes,
        row.mau ?? 0,
        row.wau ?? 0,
        row.dau ?? 0,
        row.totalGB ?? Number((row.totalBytes / 1024 ** 3).toFixed(2)),
        quotaLabel,
        row.downloadQuotaGB && row.downloadQuotaGB > 0 ? row.downloadQuotaGB : '',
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
        '',
        monthLabel,
        platform.monthGB,
        platform.daysActiveOver10Min ?? 0,
        '',
        '',
        platform.monthDownloads,
        platform.totalStreams,
        platform.totalWatchMinutes,
        platform.mau ?? 0,
        platform.wau ?? 0,
        platform.dau ?? 0,
        platform.totalGB,
        '',
        '',
      ]),
    );
  }

  for (const row of schools) { if (row.streamHistoryNote) lines.push(csvRow([row.schoolName, 'Stream history', row.streamHistoryNote])); }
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

function formatLastVideo(ref?: { title?: string; at?: string } | null): string {
  if (!ref?.title) return '';
  const when = formatWhen(ref.at);
  return when ? `${ref.title} (${when})` : ref.title;
}

function bytesToGbNumber(bytes: number): number {
  return Number(((Number(bytes) || 0) / 1024 ** 3).toFixed(2));
}

function userIdentity(row: SchoolOttUserUsageRow): string {
  return row.email || row.username || '';
}

function userUsageSectionLines(
  title: string,
  users: SchoolOttUserUsageRow[],
  identityHeader: string,
): string[] {
  const lines: string[] = [
    csvRow([title]),
    csvRow([
      'Name',
      'Username/Email',
      identityHeader,
      'Products Access',
      'Last Login',
      'No. of days active (≥10 min)',
      'Total Watch Time (min)',
      'Videos Started',
      'Videos Completed',
      'Completion Rate %',
      'Last Watched Video',
      'Last Watched At',
      'Total Stream Views',
      'Month Downloads (count)',
      'All-time Downloads (count)',
      'Month Downloads (GB)',
      'All-time Downloads (GB)',
    ]),
  ];

  for (const u of users) {
    lines.push(
      csvRow([
        u.name,
        userIdentity(u),
        u.role === 'admin'
          ? 'School login'
          : identityHeader === 'Subjects Taught'
          ? (u.subjects || []).join(', ')
          : u.classAndSection ||
            u.assignedClass?.name ||
            [u.assignedClass?.classNumber, u.assignedClass?.section].filter(Boolean).join('-') ||
            '',
        (u.products || []).join(', '),
        formatWhen(u.lastLoginAt),
        u.daysActiveOver10Min ?? 0,
        u.totalWatchMinutes ?? 0,
        u.videosStarted ?? 0,
        u.videosCompleted ?? 0,
        u.completionRate ?? 0,
        u.lastWatchedTitle || '',
        formatWhen(u.lastWatchedAt),
        u.totalStreamViews ?? 0,
        u.monthDownloadCount ?? 0,
        u.allTimeDownloadCount ?? 0,
        bytesToGbNumber(u.monthBytes),
        bytesToGbNumber(u.allTimeBytes),
      ]),
    );
  }

  return lines;
}

function watchLogSectionLines(rows: SchoolOttWatchLogRow[]): string[] {
  const lines: string[] = [
    csvRow(['Watch Log']),
    csvRow(['Name', 'Role', 'Video Title', 'Watch Time (min)', 'Progress %', 'Completed (Y/N)', 'Last Watched At']),
  ];
  for (const r of rows) {
    lines.push(
      csvRow([
        r.name,
        r.role,
        r.videoTitle,
        r.watchMinutes ?? 0,
        r.progressPercent ?? 0,
        r.completed ? 'Y' : 'N',
        formatWhen(r.lastWatchedAt),
      ]),
    );
  }
  return lines;
}

/** Full per-school report - summary, video-level downloads/streams, plus every student and teacher. */
export function buildSchoolDetailReportCsv(
  detail: SchoolOttUsageDetail,
  opts?: {
    users?: SchoolOttUserUsageRow[];
    watchLog?: SchoolOttWatchLogRow[];
  },
): string {
  const monthLabel = formatMonthKey(detail.monthKey);
  const { summary: s } = detail;
  const lines: string[] = [
    csvRow(['Viswam LMS - OTT school report']),
    csvRow(['School', detail.schoolName]),
    csvRow(['Report period', monthLabel, detail.monthKey]),
    csvRow(['Generated', new Date().toISOString()]),
    '',
    csvRow(['Summary']),
    csvRow(['Metric', 'Value']),
    csvRow(['Downloaded GB', s.monthGB ?? Number((s.monthBytes / 1024 ** 3).toFixed(2))]),
    csvRow(['No. of days active (>10 min)', s.daysActiveOver10Min ?? 0]),
    csvRow(['No. of videos downloaded', s.uniqueDownloadedVideos]),
    csvRow(['No. of videos streamed', s.uniqueStreamedVideos]),
    csvRow(['Last video streamed', formatLastVideo(s.lastVideoStreamed)]),
    csvRow(['Last video downloaded', formatLastVideo(s.lastVideoDownloaded)]),
    csvRow(['Downloads in report month', s.monthDownloads]),
    csvRow(['MAU', s.mau ?? 0]),
    csvRow(['WAU', s.wau ?? 0]),
    csvRow(['DAU', s.dau ?? 0]),
    csvRow(['Total stream views', s.totalStreams]),
    csvRow(['Stream history', s.streamHistoryNote || 'All retained counts attributed to the report month']),
    csvRow(['Watch time (minutes)', s.watchMinutes]),
    csvRow(['All-time download GB', s.totalGB ?? Number((s.totalBytes / 1024 ** 3).toFixed(2))]),
    csvRow(['Month downloads (files)', s.monthDownloads]),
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
      lines.push(csvRow(['Monthly quota cap (GB per user)', cap]));
      lines.push(
        csvRow([
          'Peak per-user quota used %',
          formatQuotaUsage(used, cap, {
            mode: 'schoolTotal',
            peakPercent: q.peakQuotaUsedPercent,
          }).percent,
        ]),
      );
    }
    lines.push('');
  }

  const users = opts?.users ?? detail.users ?? [];
  const schoolLogins = users.filter((u) => u.role === 'admin');
  const students = users.filter((u) => u.role === 'student');
  const teachers = users.filter((u) => u.role === 'teacher');
  const watchLog = opts?.watchLog || [];

  lines.push(...userUsageSectionLines('School login', schoolLogins, 'Login type'));
  lines.push('');
  lines.push(...userUsageSectionLines('Students', students, 'Class & Section'));
  lines.push('');
  lines.push(...userUsageSectionLines('Teachers', teachers, 'Subjects Taught'));
  lines.push('');
  lines.push(...watchLogSectionLines(watchLog));
  lines.push('');

  lines.push(
    csvRow(['Downloaded videos']),
    csvRow([
      'Video title',
      'Month downloads',
      'Month data',
      'Last downloaded',
    ]),
  );

  for (const v of detail.downloadedVideos) {
    lines.push(
      csvRow([
        v.title,
        v.monthDownloadCount,
        formatDataSize(v.monthBytes),
        formatWhen(v.lastDownloadedAt),
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(['Streamed videos']));
  lines.push(csvRow(['Video title', 'Stream views', 'Last streamed']));

  for (const v of detail.streamedVideos) {
    lines.push(
      csvRow([v.title, v.streamViews, formatWhen(v.lastStreamedAt)]),
    );
  }

  return `${lines.join('\n')}\n`;
}
