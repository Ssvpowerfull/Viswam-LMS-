import {
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
  type SchoolsOttUsageAnalytics,
} from '@/src/lib/super-admin/school-ott-analytics';

function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatWhen(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return '';
  }
}

const PDF_STYLES = `
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #0f172a;
    font-size: 11px;
    line-height: 1.45;
    margin: 0;
    padding: 24px;
  }
  h1 { font-size: 20px; margin: 0 0 4px; color: #0f172a; }
  h2 {
    font-size: 14px;
    margin: 24px 0 8px;
    color: #0f172a;
    border-bottom: 2px solid #10b981;
    padding-bottom: 4px;
  }
  .meta { color: #64748b; font-size: 10px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; }
  th { background: #f8fafc; text-align: left; font-weight: 600; color: #334155; }
  tr:nth-child(even) td { background: #fafafa; }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin-bottom: 16px;
  }
  .summary-item {
    padding: 10px 12px;
    border-radius: 8px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
  }
  .summary-item strong { display: block; color: #065f46; }
  .summary-item span { color: #64748b; font-size: 10px; }
`;

export function buildSchoolsBreakdownPdfHtml(
  analytics: SchoolsOttUsageAnalytics,
  schools: SchoolOttUsageRow[],
): string {
  const monthLabel = formatMonthKey(analytics.monthKey);
  const lines: string[] = [
    '<h1>Viswam LMS - OTT school breakdown</h1>',
    `<div class="meta">Report period: ${esc(monthLabel)} (${esc(analytics.monthKey)})</div>`,
    `<div class="meta">Generated: ${esc(new Date().toLocaleString())}</div>`,
  ];

  const platform = analytics.platform;
  if (platform) {
    lines.push('<h2>Platform totals</h2>');
    lines.push('<div class="summary-grid">');
    lines.push(
      `<div class="summary-item"><strong>Downloaded this month</strong><span>${esc(formatDataSize(platform.monthBytes))} · ${platform.monthDownloads} files</span></div>`,
    );
    lines.push(
      `<div class="summary-item"><strong>Total streams</strong><span>${esc(platform.totalStreams.toLocaleString())}</span></div>`,
    );
    lines.push(
      `<div class="summary-item"><strong>All-time downloads</strong><span>${esc(formatDataSize(platform.totalBytes))} · ${platform.totalDownloads} files</span></div>`,
    );
    lines.push('</div>');
  }

  lines.push('<h2>Schools</h2>');
  lines.push(
    '<table><thead><tr><th>School</th><th>Month</th><th>Downloaded this month</th><th>Month downloads</th><th>Download quota</th><th>Quota cap (GB)</th><th>Streams</th><th>Watch time</th><th>All-time downloads</th><th>All-time count</th></tr></thead><tbody>',
  );

  for (const row of schools) {
    const quotaLabel =
      row.downloadQuotaGB && row.downloadQuotaGB > 0
        ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB).label
        : '';
    lines.push(
      `<tr><td>${esc(row.schoolName)}</td><td>${esc(monthLabel)}</td><td>${esc(formatDataSize(row.monthBytes))}</td><td>${row.monthDownloads}</td><td>${esc(quotaLabel)}</td><td>${row.downloadQuotaGB && row.downloadQuotaGB > 0 ? row.downloadQuotaGB : ''}</td><td>${row.totalStreams}</td><td>${row.watchMinutes}</td><td>${esc(formatDataSize(row.totalBytes))}</td><td>${row.totalDownloads}</td></tr>`,
    );
  }

  lines.push('</tbody></table>');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${PDF_STYLES}</style></head><body>${lines.join('')}</body></html>`;
}

export function buildSchoolDetailReportPdfHtml(detail: SchoolOttUsageDetail): string {
  const monthLabel = formatMonthKey(detail.monthKey);
  const { summary: s } = detail;
  const lines: string[] = [
    '<h1>Viswam LMS - OTT school report</h1>',
    `<div class="meta"><strong>School:</strong> ${esc(detail.schoolName)}</div>`,
    `<div class="meta">Report period: ${esc(monthLabel)} (${esc(detail.monthKey)})</div>`,
    `<div class="meta">Generated: ${esc(new Date().toLocaleString())}</div>`,
    '<h2>Summary</h2>',
    '<table><tbody>',
    `<tr><th>Downloaded GB</th><td>${s.monthGB ?? Number((s.monthBytes / 1024 ** 3).toFixed(2))}</td></tr>`,
    `<tr><th>No. of days active (&gt;10 min)</th><td>${s.daysActiveOver10Min ?? 0}</td></tr>`,
    `<tr><th>No. of videos downloaded</th><td>${s.uniqueDownloadedVideos}</td></tr>`,
    `<tr><th>No. of videos streamed</th><td>${s.uniqueStreamedVideos}</td></tr>`,
    `<tr><th>Last video streamed</th><td>${esc(
      s.lastVideoStreamed?.title
        ? `${s.lastVideoStreamed.title}${s.lastVideoStreamed.at ? ` (${new Date(s.lastVideoStreamed.at).toLocaleString()})` : ''}`
        : '—',
    )}</td></tr>`,
    `<tr><th>Last video downloaded</th><td>${esc(
      s.lastVideoDownloaded?.title
        ? `${s.lastVideoDownloaded.title}${s.lastVideoDownloaded.at ? ` (${new Date(s.lastVideoDownloaded.at).toLocaleString()})` : ''}`
        : '—',
    )}</td></tr>`,
    `<tr><th>Total downloads</th><td>${s.totalDownloads}</td></tr>`,
    `<tr><th>MAU</th><td>${s.mau ?? 0}</td></tr>`,
    `<tr><th>WAU</th><td>${s.wau ?? 0}</td></tr>`,
    `<tr><th>DAU</th><td>${s.dau ?? 0}</td></tr>`,
    `<tr><th>Total stream views</th><td>${s.totalStreams}</td></tr>`,
    `<tr><th>Watch time (minutes)</th><td>${s.watchMinutes}</td></tr>`,
    `<tr><th>All-time download GB</th><td>${s.totalGB ?? Number((s.totalBytes / 1024 ** 3).toFixed(2))}</td></tr>`,
    '</tbody></table>',
  ];

  if (detail.quota) {
    const q = detail.quota;
    const used = q.schoolBytesUsed ?? s.monthBytes;
    const cap = q.schoolMonthlyDownloadGB;
    lines.push('<h2>Download quota</h2>');
    lines.push('<table><tbody>');
    lines.push(
      `<tr><th>Downloads enabled</th><td>${q.downloadsEnabled === false ? 'No' : 'Yes'}</td></tr>`,
    );
    lines.push(`<tr><th>Quota used</th><td>${esc(formatDataSize(used))}</td></tr>`);
    if (cap && cap > 0) {
      lines.push(`<tr><th>Monthly quota cap (GB)</th><td>${cap}</td></tr>`);
      lines.push(`<tr><th>Quota used %</th><td>${formatQuotaUsage(used, cap).percent}%</td></tr>`);
    }
    lines.push('</tbody></table>');
  }

  const usersWithDownloads = (detail.users || []).filter(
    (u) => u.monthBytes > 0 || u.allTimeBytes > 0,
  );
  if (usersWithDownloads.length) {
    lines.push('<h2>User download usage</h2>');
    lines.push(
      '<table><thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Month downloads</th><th>Month data</th><th>All-time downloads</th><th>All-time data</th></tr></thead><tbody>',
    );
    for (const u of usersWithDownloads) {
      lines.push(
        `<tr><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td>${esc(u.email)}</td><td>${u.monthDownloadCount}</td><td>${esc(formatDataSize(u.monthBytes))}</td><td>${u.allTimeDownloadCount}</td><td>${esc(formatDataSize(u.allTimeBytes))}</td></tr>`,
      );
    }
    lines.push('</tbody></table>');
  }

  lines.push('<h2>Downloaded videos</h2>');
  lines.push(
    '<table><thead><tr><th>Video title</th><th>Content ID</th><th>Month downloads</th><th>Month data</th><th>All-time downloads</th><th>All-time data</th><th>Last downloaded</th></tr></thead><tbody>',
  );
  for (const v of detail.downloadedVideos) {
    lines.push(
      `<tr><td>${esc(v.title)}</td><td>${esc(v.contentId)}</td><td>${v.monthDownloadCount}</td><td>${esc(formatDataSize(v.monthBytes))}</td><td>${v.downloadCount}</td><td>${esc(formatDataSize(v.totalBytes))}</td><td>${esc(formatWhen(v.lastDownloadedAt))}</td></tr>`,
    );
  }
  lines.push('</tbody></table>');

  lines.push('<h2>Streamed videos</h2>');
  lines.push(
    '<table><thead><tr><th>Video title</th><th>Content ID</th><th>Stream views</th><th>Last streamed</th></tr></thead><tbody>',
  );
  for (const v of detail.streamedVideos) {
    lines.push(
      `<tr><td>${esc(v.title)}</td><td>${esc(v.contentId)}</td><td>${v.streamViews}</td><td>${esc(formatWhen(v.lastStreamedAt))}</td></tr>`,
    );
  }
  lines.push('</tbody></table>');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>${PDF_STYLES}</style></head><body>${lines.join('')}</body></html>`;
}
