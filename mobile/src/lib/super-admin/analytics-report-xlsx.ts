import * as XLSX from 'xlsx';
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

function buildUserUsageSheetRows(
  users: SchoolOttUserUsageRow[],
  identityHeader: string,
): (string | number)[][] {
  return [
    [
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
    ],
    ...users.map((u) => [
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
  ];
}

function buildUserUsageSheet(users: SchoolOttUserUsageRow[], identityHeader: string): XLSX.WorkSheet {
  const sheet = XLSX.utils.aoa_to_sheet(buildUserUsageSheetRows(users, identityHeader));
  sheet['!autofilter'] = { ref: `A1:Q${Math.max(1, users.length + 1)}` };
  return sheet;
}

/** All schools summary — one row per school, same columns as the CSV export. */
export function buildSchoolsBreakdownWorkbook(
  analytics: SchoolsOttUsageAnalytics,
  schools: SchoolOttUsageRow[],
): XLSX.WorkBook {
  const monthLabel = formatMonthKey(analytics.monthKey);
  const rows: (string | number)[][] = [
    ['Viswam LMS - OTT school breakdown'],
    ['Report period', monthLabel, analytics.monthKey],
    ['Generated', new Date().toISOString()],
    [],
    [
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
    ],
  ];

  for (const row of schools) {
    const quotaLabel =
      row.downloadQuotaGB && row.downloadQuotaGB > 0
        ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB, {
            mode: 'schoolTotal',
            peakPercent: row.quotaUsedPercent,
          }).label
        : '';
    rows.push([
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
    ]);
  }

  const platform = analytics.platform;
  if (platform) {
    rows.push([]);
    rows.push(['Platform totals']);
    rows.push([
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
    ]);
  }

  const wb = XLSX.utils.book_new();
  for (const row of schools) { if (row.streamHistoryNote) rows.push([row.schoolName, "Stream history", row.streamHistoryNote]); }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!autofilter'] = { ref: `A5:P${Math.max(5, schools.length + 5)}` };
  XLSX.utils.book_append_sheet(wb, sheet, 'Schools');
  return wb;
}

/** Full per-school report — summary, videos, plus Students / Teachers / Watch Log sheets. */
export function buildSchoolDetailReportWorkbook(
  detail: SchoolOttUsageDetail,
  opts?: {
    users?: SchoolOttUserUsageRow[];
    watchLog?: SchoolOttWatchLogRow[];
  },
): XLSX.WorkBook {
  const monthLabel = formatMonthKey(detail.monthKey);
  const { summary: s } = detail;

  const summaryRows: (string | number)[][] = [
    ['Viswam LMS - OTT school report'],
    ['School', detail.schoolName],
    ['Report period', monthLabel, detail.monthKey],
    ['Generated', new Date().toISOString()],
    [],
    ['Metric', 'Value'],
    ['Downloaded GB', s.monthGB ?? Number((s.monthBytes / 1024 ** 3).toFixed(2))],
    ['No. of days active (>10 min)', s.daysActiveOver10Min ?? 0],
    ['No. of videos downloaded', s.uniqueDownloadedVideos],
    ['No. of videos streamed', s.uniqueStreamedVideos],
    ['Last video streamed', formatLastVideo(s.lastVideoStreamed)],
    ['Last video downloaded', formatLastVideo(s.lastVideoDownloaded)],
    ['Downloads in report month', s.monthDownloads],
    ['MAU', s.mau ?? 0],
    ['WAU', s.wau ?? 0],
    ['DAU', s.dau ?? 0],
    ['Total stream views', s.totalStreams],
    ['Stream history', s.streamHistoryNote || 'All retained counts attributed to the report month'],
    ['Watch time (minutes)', s.watchMinutes],
    ['All-time download GB', s.totalGB ?? Number((s.totalBytes / 1024 ** 3).toFixed(2))],
    ['Month downloads (files)', s.monthDownloads],
  ];

  if (detail.quota) {
    const q = detail.quota;
    const used = q.schoolBytesUsed ?? s.monthBytes;
    const cap = q.schoolMonthlyDownloadGB;
    summaryRows.push([]);
    summaryRows.push(['Download quota']);
    summaryRows.push(['Downloads enabled', q.downloadsEnabled === false ? 'No' : 'Yes']);
    summaryRows.push(['Quota used', formatDataSize(used)]);
    if (cap && cap > 0) {
      summaryRows.push(['Monthly quota cap (GB per user)', cap]);
      summaryRows.push([
        'Peak per-user quota used %',
        formatQuotaUsage(used, cap, {
          mode: 'schoolTotal',
          peakPercent: q.peakQuotaUsedPercent,
        }).percent,
      ]);
    }
  }

  const downloadedRows: (string | number)[][] = [
    ['Video title', 'Month downloads', 'Month data', 'Last downloaded'],
    ...detail.downloadedVideos.map((v) => [
      v.title,
      v.monthDownloadCount,
      formatDataSize(v.monthBytes),
      formatWhen(v.lastDownloadedAt),
    ]),
  ];

  const streamedRows: (string | number)[][] = [
    ['Video title', 'Stream views', 'Last streamed'],
    ...detail.streamedVideos.map((v) => [v.title, v.streamViews, formatWhen(v.lastStreamedAt)]),
  ];

  const users = opts?.users ?? detail.users ?? [];
  const schoolLogins = users.filter((u) => u.role === 'admin');
  const students = users.filter((u) => u.role === 'student');
  const teachers = users.filter((u) => u.role === 'teacher');
  const watchLog = opts?.watchLog || [];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(downloadedRows), 'Downloaded videos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(streamedRows), 'Streamed videos');
  XLSX.utils.book_append_sheet(
    wb,
    buildUserUsageSheet(schoolLogins, 'Login type'),
    'School login',
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildUserUsageSheet(students, 'Class & Section'),
    'Students',
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildUserUsageSheet(teachers, 'Subjects Taught'),
    'Teachers',
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['Name', 'Role', 'Video Title', 'Watch Time (min)', 'Progress %', 'Completed (Y/N)', 'Last Watched At'],
      ...watchLog.map((r) => [
        r.name,
        r.role,
        r.videoTitle,
        r.watchMinutes ?? 0,
        r.progressPercent ?? 0,
        r.completed ? 'Y' : 'N',
        formatWhen(r.lastWatchedAt),
      ]),
    ]),
    'Watch Log',
  );
  return wb;
}

export function workbookToBase64(wb: XLSX.WorkBook): string {
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string;
}
