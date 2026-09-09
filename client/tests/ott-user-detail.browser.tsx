// Real report, login dialog and export builders; synthetic data and no application API access.
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as XLSX from 'xlsx';
import { SchoolDetail } from '../src/components/desktop/superadmin/SuperAdminAnalyticsMobile';
import { buildSchoolDetailReportCsv, buildSchoolsBreakdownCsv } from '../src/lib/super-admin/analytics-report-csv';
import { buildSchoolDetailReportWorkbook, buildSchoolsBreakdownWorkbook } from '../src/lib/super-admin/analytics-report-xlsx';
import '../src/index.css';

const results = document.getElementById('results')!;
const root = createRoot(document.getElementById('root')!);
document.body.style.cssText = '--m-text:#253041;--m-text-muted:#657084;--m-surface:white;--m-border:#dfe3e8;--m-accent:#0284c7;background:#f5f5f2';
const user = { userId: 'login-1', role: 'teacher', name: 'Teacher', username: 'school_teacher', email: '', subjects: ['Maths_6'], monthBytes: 100, allTimeBytes: 300, allTimeDownloadCount: 2, monthDownloadCount: 1, totalStreamViews: 2, totalWatchMinutes: 25, videosStarted: 2, videosCompleted: 1, completionRate: 33, videosStreamed: 1 };
const baseVideo = { hasAccess: true, downloaded: false, downloadedAt: null, downloadBytes: 0, streamViews: 0, lastStreamedAt: null, watched: false, completed: false, progressPercent: 0, streamProgressPercent: null, downloadProgressPercent: null, watchMinutes: 0, lastWatchedAt: null };
const loginDetail = {
  schoolId: 'school-1', scope: 'all-time', user: { ...user, lastLoginAt: null },
  summary: { downloadedVideos: 2, streamedVideos: 1, totalStreamViews: 2, accessibleVideos: 3, watchedVideos: 2, completedVideos: 1, notStartedVideos: 1, progressPercent: 67, completionPercent: 33 },
  videos: [
    { ...baseVideo, contentId: 'a', title: 'Fractions', downloaded: true, streamViews: 2, watched: true, progressPercent: 60, streamProgressPercent: 40, downloadProgressPercent: 60 },
    { ...baseVideo, contentId: 'b', title: 'Geometry', downloaded: true, watched: true, completed: true, progressPercent: 100 },
    { ...baseVideo, contentId: 'c', title: 'Algebra' },
  ],
};
function report(monthKey: string): any {
  const n = Number(monthKey.slice(-2));
  return { schoolId: 'school-1', schoolName: 'Report school', monthKey, users: [user],
    summary: { monthBytes: n * 100, monthGB: n, totalBytes: 90000, totalGB: 90, monthDownloads: n, totalDownloads: 999, totalStreams: n + 10, uniqueDownloadedVideos: 1, uniqueStreamedVideos: 1, watchMinutes: 25, streamHistoryIncomplete: true, streamHistoryNote: 'Partial stream history: older counts cannot be assigned to one month.' },
    downloadedVideos: [{ contentId: 'd', title: `${monthKey} download`, monthDownloadCount: n, downloadCount: n, monthBytes: n * 100, totalBytes: n * 100, lastDownloadedAt: `${monthKey}-12T12:00:00Z` }],
    streamedVideos: [{ contentId: 's', title: `${monthKey} stream`, streamViews: n + 10, lastStreamedAt: `${monthKey}-15T12:00:00Z` }],
  };
}
let failLogin = false, slowJune = false;
const requests: string[] = [];
window.fetch = async (input) => {
  const url = new URL(String(input), location.href);
  requests.push(url.pathname + url.search);
  if (url.pathname.endsWith('/users/login-1/usage-detail')) {
    if (failLogin) return Response.json({ message: 'Temporary report failure' }, { status: 503 });
    return Response.json({ data: loginDetail });
  }
  if (url.pathname.endsWith('/watch-log')) return Response.json({ data: { rows: [] } });
  if (url.pathname.endsWith('/schools/school-1/usage-detail')) {
    const monthKey = url.searchParams.get('monthKey')!;
    if (slowJune && monthKey === '2026-06') await new Promise((resolve) => setTimeout(resolve, 250));
    return Response.json({ data: report(monthKey) });
  }
  throw new Error(`Unexpected network request ${url.pathname}`);
};
const errors: string[] = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));
const settle = (delay = 100) => new Promise((resolve) => setTimeout(resolve, delay));
const check = (condition: unknown, message: string) => { if (!condition) throw new Error(message); results.textContent += `\nPASS: ${message}`; };
const text = () => document.getElementById('root')!.textContent || '';
const dialog = () => document.querySelector('[role="dialog"]')!;
const click = (label: string) => { const button = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label); if (!button) throw new Error(`Button missing: ${label}`); button.click(); };
const render = async (month: string) => { root.render(<StrictMode><SchoolDetail schoolId="school-1" schoolName="Report school" monthKey={month} onMonthKeyChange={() => {}} onBack={() => {}} /></StrictMode>); await settle(); };

try {
  results.textContent = 'OTT report browser checks';
  await render('2026-06');
  for (let attempt = 0; attempt < 30 && !text().includes('2026-06 download'); attempt++) await settle();
  check(text().includes('2026-06 download') && text().includes('6 downloads'), 'June cards and lists use June data');
  click('View video details for school_teacher'); await settle();
  check(dialog().textContent?.includes('2 / 3'), 'clicking a login opens watched / accessible progress');
  check(dialog().textContent?.includes('40%') && dialog().textContent?.includes('60%'), 'stream and download percentages appear separately');
  check(dialog().textContent?.includes('Older viewing records'), 'legacy missing mode percentages are explained');
  click('Not started'); await settle();
  check(dialog().textContent?.includes('Algebra') && !dialog().textContent?.includes('Fractions'), 'Not started filter uses accessible unwatched videos');
  click('Downloaded'); await settle();
  check(dialog().textContent?.includes('Fractions') && !dialog().textContent?.includes('Algebra'), 'Downloaded filter shows downloaded videos');
  click('Close'); await settle();
  failLogin = true; click('View video details for school_teacher'); await settle();
  check(dialog().querySelector('[role="alert"]')?.textContent?.includes('Temporary report failure'), 'a failed login request has an actionable error');
  failLogin = false; click('Retry'); await settle();
  check(dialog().textContent?.includes('Fractions'), 'retry recovers login details');
  click('Close'); await settle();
  await render('2026-08');
  check(text().includes('2026-08 stream') && !text().includes('2026-06 stream'), 'changing month replaces report data');
  slowJune = true;
  await render('2026-06'); await render('2026-07'); await settle(350);
  check(text().includes('2026-07 download') && !text().includes('2026-06 download'), 'a slow earlier month response cannot replace the selected month');
  const june = report('2026-06');
  const csv = buildSchoolDetailReportCsv(june);
  check(csv.includes('Downloads in report month,6') && !csv.includes('999') && csv.includes('Partial stream history'), 'CSV exports selected month totals and history limitations');
  const workbook = buildSchoolDetailReportWorkbook(june);
  const sheets = workbook.SheetNames.map((name) => XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1 }));
  check(JSON.stringify(sheets).includes('Partial stream history') && !JSON.stringify(sheets).includes('999'), 'Excel exports agree with CSV monthly totals');
  const school = { ...june.summary, schoolId: 'school-1', schoolName: 'Report school', monthKey: june.monthKey, videosDownloaded: 1, videosStreamed: 1 };
  const analytics: any = { monthKey: june.monthKey, schools: [school], platform: { ...june.summary, totalWatchMinutes: 25 } };
  check(buildSchoolsBreakdownCsv(analytics, [school]).includes('Partial stream history'), 'school breakdown CSV retains partial-history note');
  const overview = buildSchoolsBreakdownWorkbook(analytics, [school]);
  check(JSON.stringify(XLSX.utils.sheet_to_json(overview.Sheets.Schools)).includes('Partial stream history'), 'school breakdown Excel retains partial-history note');
  check(errors.length === 0, 'no browser runtime errors');
  click('View video details for school_teacher'); await settle();
  results.textContent += '\nALL CHECKS PASSED';
} catch (error) { results.textContent += `\nFAIL: ${String(error)}`; console.error(error); }
