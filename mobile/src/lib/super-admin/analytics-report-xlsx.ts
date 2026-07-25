import * as XLSX from 'xlsx';
import {
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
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
      'Month',
      'Downloaded GB',
      'No. of days active (>10 min)',
      'No. of videos downloaded',
      'No. of videos streamed',
      'Total downloads',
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
        ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB).label
        : '';
    rows.push([
      row.schoolName,
      monthLabel,
      row.monthGB ?? Number((row.monthBytes / 1024 ** 3).toFixed(2)),
      row.daysActiveOver10Min ?? 0,
      row.videosDownloaded ?? 0,
      row.videosStreamed ?? 0,
      row.totalDownloads,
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
      monthLabel,
      platform.monthGB,
      platform.daysActiveOver10Min ?? 0,
      '',
      '',
      platform.totalDownloads,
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
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Schools');
  return wb;
}

/** Full per-school report — summary, quota, per-user usage, and video-level downloads/streams. */
export function buildSchoolDetailReportWorkbook(detail: SchoolOttUsageDetail): XLSX.WorkBook {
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
    ['Total downloads', s.totalDownloads],
    ['MAU', s.mau ?? 0],
    ['WAU', s.wau ?? 0],
    ['DAU', s.dau ?? 0],
    ['Total stream views', s.totalStreams],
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
      summaryRows.push(['Monthly quota cap (GB)', cap]);
      summaryRows.push(['Quota used %', formatQuotaUsage(used, cap).percent]);
    }
  }

  const usersWithDownloads = (detail.users || []).filter(
    (u) => u.monthBytes > 0 || u.allTimeBytes > 0,
  );
  const userRows: (string | number)[][] = [
    ['Name', 'Role', 'Email', 'Month downloads', 'Month data', 'All-time downloads', 'All-time data'],
    ...usersWithDownloads.map((u) => [
      u.name,
      u.role,
      u.email,
      u.monthDownloadCount,
      formatDataSize(u.monthBytes),
      u.allTimeDownloadCount,
      formatDataSize(u.allTimeBytes),
    ]),
  ];

  const downloadedRows: (string | number)[][] = [
    ['Video title', 'Content ID', 'Month downloads', 'Month data', 'All-time downloads', 'All-time data', 'Last downloaded'],
    ...detail.downloadedVideos.map((v) => [
      v.title,
      v.contentId,
      v.monthDownloadCount,
      formatDataSize(v.monthBytes),
      v.downloadCount,
      formatDataSize(v.totalBytes),
      formatWhen(v.lastDownloadedAt),
    ]),
  ];

  const streamedRows: (string | number)[][] = [
    ['Video title', 'Content ID', 'Stream views', 'Last streamed'],
    ...detail.streamedVideos.map((v) => [v.title, v.contentId, v.streamViews, formatWhen(v.lastStreamedAt)]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');
  if (usersWithDownloads.length) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(userRows), 'User usage');
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(downloadedRows), 'Downloaded videos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(streamedRows), 'Streamed videos');
  return wb;
}

export function workbookToBase64(wb: XLSX.WorkBook): string {
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' }) as string;
}
