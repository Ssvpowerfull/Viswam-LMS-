/**
 * Generate client-facing Platform Intelligence Report (.docx)
 * from verified production metrics JSON only.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  VerticalAlign,
} from 'docx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..', '..');
const data = JSON.parse(
  fs.readFileSync(path.join(root, 'reports', 'platform-intelligence-data.json'), 'utf8'),
);

const NAVY = '1B3A5C';
const SLATE = '334155';
const MUTED = '64748B';
const RULE = 'CBD5E1';
const HEADER_BG = '1B3A5C';
const ALT_ROW = 'F8FAFC';
const WHITE = 'FFFFFF';
const ACCENT = '0F766E';

const NA = 'Not available for this reporting period';
const CAP = 'Capacity pending validation';

const e = data.executive;
const a = data.audience;
const g = data.engagement;
const m = data.mediaDelivery;
const u = data.unavailable;
const inst = data.institutions;
const meta = data.meta;

const fmt = (n) => {
  if (n == null || Number.isNaN(n)) return NA;
  if (typeof n === 'string') return n;
  return Number(n).toLocaleString('en-IN');
};

const fmtDec = (n, d = 2) => {
  if (n == null || Number.isNaN(n)) return NA;
  return Number(n).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: d,
  });
};

const fmtPct = (n) => {
  if (n == null || Number.isNaN(n)) return NA;
  return `${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
};

const fmtMin = (n) => {
  if (n == null || Number.isNaN(n)) return NA;
  const mins = Math.round(n);
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  if (h <= 0) return `${rem} min`;
  return `${h} h ${rem} min`;
};

function p(text, opts = {}) {
  return new Paragraph({
    spacing: { after: opts.after ?? 120, before: opts.before ?? 0, line: opts.line },
    alignment: opts.align,
    ...opts,
    children: [
      new TextRun({
        text: String(text ?? ''),
        bold: opts.bold,
        italics: opts.italics,
        size: opts.size ?? 20,
        font: 'Calibri',
        color: opts.color ?? SLATE,
      }),
    ],
  });
}

function heading(text, level = HeadingLevel.HEADING_1) {
  return new Paragraph({
    heading: level,
    spacing: { before: level === HeadingLevel.HEADING_1 ? 280 : 200, after: 140 },
    border:
      level === HeadingLevel.HEADING_1
        ? { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 8 } }
        : undefined,
    children: [
      new TextRun({
        text,
        bold: true,
        size: level === HeadingLevel.HEADING_1 ? 28 : 22,
        font: 'Calibri',
        color: NAVY,
      }),
    ],
  });
}

function sourceNote(text) {
  return new Paragraph({
    spacing: { after: 160, before: 40 },
    children: [
      new TextRun({
        text: `Data source: ${text}`,
        italics: true,
        size: 16,
        font: 'Calibri',
        color: MUTED,
      }),
    ],
  });
}

function cell(text, opts = {}) {
  const isHeader = !!opts.header;
  return new TableCell({
    width: { size: opts.width || 2400, type: WidthType.DXA },
    shading: {
      type: ShadingType.CLEAR,
      fill: isHeader ? HEADER_BG : opts.alt ? ALT_ROW : WHITE,
    },
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: opts.align || (isHeader ? AlignmentType.LEFT : AlignmentType.LEFT),
        children: [
          new TextRun({
            text: String(text ?? ''),
            bold: isHeader || opts.bold,
            size: isHeader ? 17 : 18,
            font: 'Calibri',
            color: isHeader ? WHITE : SLATE,
          }),
        ],
      }),
    ],
  });
}

function kpiTable(rows) {
  // rows: [metric, value, sourceCategory]
  const widths = [3200, 2800, 3200];
  return new Table({
    width: { size: 9200, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({
        children: [
          cell('Metric', { header: true, width: widths[0] }),
          cell('Value', { header: true, width: widths[1] }),
          cell('Source category', { header: true, width: widths[2] }),
        ],
      }),
      ...rows.map(
        (r, i) =>
          new TableRow({
            children: [
              cell(r[0], { width: widths[0], alt: i % 2 === 1, bold: true }),
              cell(r[1], { width: widths[1], alt: i % 2 === 1 }),
              cell(r[2], { width: widths[2], alt: i % 2 === 1 }),
            ],
          }),
      ),
    ],
  });
}

function simpleTable(headers, bodyRows) {
  const colCount = headers.length;
  const width = Math.floor(9200 / colCount);
  const widths = Array(colCount).fill(width);
  return new Table({
    width: { size: 9200, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({
        children: headers.map((h, i) => cell(h, { header: true, width: widths[i] })),
      }),
      ...bodyRows.map(
        (row, i) =>
          new TableRow({
            children: row.map((v, j) =>
              cell(v, { width: widths[j], alt: i % 2 === 1, bold: j === 0 }),
            ),
          }),
      ),
    ],
  });
}

const periodLabel = `Reporting day ${meta.reportingDayIst} · Month ${meta.reportingMonthIst} · ${meta.timezone}`;

const titleChildren = [
  new Paragraph({ spacing: { before: 1200 }, children: [] }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 200 },
    children: [
      new TextRun({
        text: 'VISHWAM LMS',
        bold: true,
        size: 56,
        font: 'Calibri',
        color: NAVY,
      }),
    ],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 400 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 18, color: ACCENT, space: 1 },
    },
    children: [
      new TextRun({
        text: 'Platform Intelligence Report',
        size: 36,
        font: 'Calibri',
        color: SLATE,
      }),
    ],
  }),
  new Paragraph({ spacing: { before: 400 }, children: [] }),
  p('Executive analytics summary for institutional stakeholders', {
    align: AlignmentType.CENTER,
    size: 22,
    color: MUTED,
    after: 400,
  }),
  new Paragraph({ spacing: { before: 600 }, children: [] }),
  simpleTable(
    ['Field', 'Detail'],
    [
      ['Reporting period', periodLabel],
      ['Generation date', meta.generatedAtIst],
      ['Timezone', meta.timezone],
      ['Last data update', meta.lastDataUpdateIst],
      ['Document classification', 'Client-facing · Aggregated metrics only'],
    ],
  ),
  new Paragraph({ spacing: { before: 800 }, children: [] }),
  p(
    'Figures in this report are drawn from verified production Data Services for the stated reporting period. Where a metric cannot be verified from platform telemetry, it is marked “Not available for this reporting period.” Capacity figures requiring formal load validation are marked “Capacity pending validation.”',
    { size: 18, color: MUTED, after: 200 },
  ),
  p('Individual user identities are not disclosed.', {
    size: 18,
    color: MUTED,
    italics: true,
  }),
];

const doc = new Document({
  styles: {
    default: {
      document: {
        styles: [
          {
            id: 'Normal',
            run: { font: 'Calibri', size: 20, color: SLATE },
          },
        ],
      },
    },
  },
  sections: [
    {
      properties: {
        page: {
          margin: { top: 720, bottom: 720, left: 720, right: 720 },
          titlePage: true,
        },
      },
      headers: {
        first: new Header({
          children: [new Paragraph({ children: [] })],
        }),
        default: new Header({
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: 'Vishwam LMS  ·  Platform Intelligence Report',
                  size: 14,
                  font: 'Calibri',
                  color: MUTED,
                }),
              ],
            }),
          ],
        }),
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              border: {
                top: { style: BorderStyle.SINGLE, size: 6, color: RULE, space: 8 },
              },
              children: [
                new TextRun({
                  text: `Confidential  ·  ${meta.reportingDayIst} IST  ·  Page `,
                  size: 14,
                  font: 'Calibri',
                  color: MUTED,
                }),
                new TextRun({
                  children: [PageNumber.CURRENT],
                  size: 14,
                  font: 'Calibri',
                  color: MUTED,
                }),
                new TextRun({
                  text: ' of ',
                  size: 14,
                  font: 'Calibri',
                  color: MUTED,
                }),
                new TextRun({
                  children: [PageNumber.TOTAL_PAGES],
                  size: 14,
                  font: 'Calibri',
                  color: MUTED,
                }),
              ],
            }),
          ],
        }),
      },
      children: [
        ...titleChildren,
        new Paragraph({ children: [], pageBreakBefore: true }),


        // 1. Executive Snapshot
        heading('1. Executive Snapshot'),
        p(
          'Platform scale and verified activity for the current reporting day and month.',
          { size: 19, after: 160 },
        ),
        kpiTable([
          [
            'Total registered users (combined)',
            fmt(e.totalRegisteredPeople),
            'Identity registries (accounts + teachers)',
          ],
          [
            'User registry accounts',
            fmt(e.totalRegisteredUsers),
            'Identity registry — User records',
          ],
          ['Total students', fmt(e.students), 'Identity registry — role = student'],
          [
            'Total teachers',
            fmt(e.teachers),
            'Identity registry — Teacher records',
          ],
          [
            'Total administrators',
            fmt(e.administrators),
            'Identity registry — role = admin',
          ],
          [
            'Total institutions',
            fmt(e.institutions),
            'Institution registry',
          ],
          ['Users online now', u.usersOnlineNow, 'Live presence telemetry'],
          ['Concurrent users', u.concurrentUsers, 'Live concurrency telemetry'],
          [
            'Concurrent video viewers',
            u.concurrentVideoViewers,
            'Live media concurrency telemetry',
          ],
          [
            'Active users today (login)',
            fmt(a.combinedLoginToday),
            'Authentication activity (users + teachers)',
          ],
          [
            'Active users today (media)',
            fmt(a.ottDau),
            'Media engagement ledger (OTT daily activity)',
          ],
          [
            'Study sessions today',
            fmt(g.studySessionsToday),
            'Study-session ledger',
          ],
          [
            'Peak concurrency',
            u.peakConcurrency,
            'Live concurrency telemetry',
          ],
          [
            'Peak concurrency time',
            u.peakConcurrencyTime,
            'Live concurrency telemetry',
          ],
          [
            'Data delivered today (downloads)',
            `${fmtDec(e.dataDeliveredTodayGb)} GB`,
            'Object Storage / Media Delivery — download entitlements',
          ],
          [
            'Data delivered this month (downloads)',
            `${fmtDec(e.dataDeliveredMonthGb)} GB`,
            'Object Storage / Media Delivery — download entitlements',
          ],
          [
            'Platform availability',
            u.platformAvailabilityTelemetry,
            'Application Delivery health telemetry',
          ],
        ]),
        sourceNote(
          'Identity registries, authentication last-login stamps, OTT daily activity, and download entitlement records. Live presence, concurrency, and availability SLOs are not present in verified Data Services for this period.',
        ),

        // 2. Audience
        heading('2. Audience and Live Activity'),
        heading('2.1 Audience growth and active users', HeadingLevel.HEADING_2),
        kpiTable([
          ['New accounts today', fmt(a.newAccountsToday), 'Identity registries'],
          ['New accounts this week', fmt(a.newAccountsWeek), 'Identity registries'],
          ['New accounts this month', fmt(a.newAccountsMonth), 'Identity registries'],
          [
            'Daily active users (login)',
            fmt(a.combinedLoginToday),
            'Authentication activity',
          ],
          [
            'Weekly active users (login)',
            fmt(a.combinedLoginWeek),
            'Authentication activity',
          ],
          [
            'Monthly active users (login)',
            fmt(a.combinedLoginMonth),
            'Authentication activity',
          ],
          [
            'Daily active users (media)',
            fmt(a.ottDau),
            'Media engagement ledger',
          ],
          [
            'Weekly active users (media)',
            fmt(a.ottWau),
            'Media engagement ledger',
          ],
          [
            'Monthly active users (media)',
            fmt(a.ottMau),
            'Media engagement ledger',
          ],
          [
            'Returning users today (login)',
            fmt(a.returningUsersToday),
            'Authentication activity',
          ],
          [
            'Returning users this week (login)',
            fmt(a.returningUsersWeek),
            'Authentication activity',
          ],
          [
            'Returning users this month (login)',
            fmt(a.returningUsersMonth),
            'Authentication activity',
          ],
          [
            'New users also active today (login)',
            fmt(a.newUsersAlsoActiveToday),
            'Authentication activity',
          ],
        ]),
        heading('2.2 Live activity snapshot', HeadingLevel.HEADING_2),
        kpiTable([
          [
            'Online users by role',
            u.onlineUsersByRoleLive,
            'Live presence telemetry',
          ],
          [
            'Online users by application channel',
            u.onlineUsersByChannelLive,
            'Live presence telemetry',
          ],
          [
            'Login activity today by role (User registry)',
            `Students ${fmt(a.loginByRoleToday?.student || 0)} · Administrators ${fmt(a.loginByRoleToday?.admin || 0)} · Platform operators ${fmt(a.loginByRoleToday?.['super-admin'] || 0)}`,
            'Authentication activity (User registry)',
          ],
          [
            'Teacher logins today',
            fmt(a.teacherLoginToday),
            'Authentication activity (Teacher registry)',
          ],
          ['Current browsing users', u.currentBrowsingUsers, 'Live presence telemetry'],
          [
            'Current video viewers',
            u.currentVideoViewers,
            'Live media concurrency telemetry',
          ],
          [
            'Current examination users',
            u.currentExaminationUsers,
            'Live examination telemetry',
          ],
          [
            'Current downloads in progress',
            u.currentDownloadsInProgress,
            'Live download telemetry',
          ],
          ['Concurrency trend', u.concurrencyTrend, 'Live concurrency telemetry'],
          [
            'Downloads completed today',
            fmt(g.downloadsToday),
            'Media Delivery — download entitlements',
          ],
        ]),
        sourceNote(
          'Login-based activity uses last successful authentication timestamps. Media DAU/WAU/MAU count unique users with verified OTT engagement on the relevant IST calendar days. Live “online now” and channel concurrency are not instrumented in production Data Services.',
        ),

        // 3. Engagement
        heading('3. Engagement and Adoption'),
        kpiTable([
          [
            'Study sessions this month',
            fmt(g.studySessionsMonth),
            'Study-session ledger',
          ],
          [
            'Average study-session duration (month)',
            g.avgSessionDurationMinutesMonth == null
              ? NA
              : fmtMin(g.avgSessionDurationMinutesMonth),
            'Study-session ledger',
          ],
          [
            'Learning paths in catalog',
            fmt(g.learningPaths),
            'Content catalog',
          ],
          [
            'Media titles in catalog',
            fmt(g.catalogContents),
            'Content catalog',
          ],
          [
            'Video play records (all-time progress)',
            fmt(g.videoPlayRecords),
            'Media watch-progress ledger',
          ],
          [
            'Unique viewers (all-time progress)',
            fmt(g.uniqueViewersAllTime),
            'Media watch-progress ledger',
          ],
          [
            'Total watch time (all-time)',
            `${fmtDec(g.totalWatchHoursAllTime)} hours`,
            'Media watch-progress ledger',
          ],
          [
            'Average watch time per viewer',
            `${fmtDec(g.avgWatchHoursPerViewer)} hours`,
            'Media watch-progress ledger',
          ],
          [
            'Watch time today',
            `${fmtDec(g.watchHoursToday)} hours`,
            'Media engagement ledger',
          ],
          [
            'Watch time this month',
            `${fmtDec(g.watchHoursMonth)} hours`,
            'Media engagement ledger',
          ],
          [
            'Video completion rate',
            fmtPct(g.videoCompletionRatePct),
            'Media watch-progress ledger',
          ],
          [
            'Average progress on started titles',
            fmtPct(g.avgProgressPercent),
            'Media watch-progress ledger',
          ],
          [
            'Stream view events (recorded)',
            fmt(g.streamViewsTotal),
            'Media Delivery — stream view counters',
          ],
          [
            'Unique streaming users (recorded)',
            fmt(g.streamUniqueUsers),
            'Media Delivery — stream view counters',
          ],
          [
            'Downloads this month',
            fmt(g.downloadsMonth),
            'Media Delivery — download entitlements',
          ],
          [
            'Unique downloaders this month',
            fmt(g.downloadUsersMonth),
            'Media Delivery — download entitlements',
          ],
          [
            'Examination attempts today',
            fmt(g.examAttemptsToday),
            'Assessment results ledger',
          ],
          [
            'Examination attempts this month',
            fmt(g.examAttemptsMonth),
            'Assessment results ledger',
          ],
          [
            'Unique examination participants (month)',
            fmt(g.examUniqueParticipantsMonth),
            'Assessment results ledger',
          ],
          [
            'Examinations in catalog',
            fmt(g.examsInCatalog),
            'Assessment catalog',
          ],
          [
            'Active institutions (month)',
            fmt(g.activeInstitutionsMonth),
            'Institution + engagement rollup',
          ],
        ]),
        heading('3.1 Most active institutions (month)', HeadingLevel.HEADING_2),
        simpleTable(
          ['Institution', 'Users', 'Active (mo)', 'Downloads', 'Data (GB)', 'Watch (h)'],
          g.mostActiveInstitutions.slice(0, 12).map((r) => [
            (r.name || '').slice(0, 42),
            fmt(r.users),
            fmt(r.activeUsersMonth),
            fmt(r.downloadsMonth),
            fmtDec(r.downloadGbMonth),
            fmtDec(r.watchHoursMonth),
          ]),
        ),
        heading('3.2 Activity across channels', HeadingLevel.HEADING_2),
        kpiTable([
          [
            'Live split — web / mobile / TV / desktop',
            u.liveChannelSplitWebMobileTvDesktop,
            'Application channel telemetry',
          ],
          [
            'Registered mobile push endpoints',
            g.registeredPushDevicesByPlatform?.length
              ? g.registeredPushDevicesByPlatform
                  .map((x) => `${x.platform}: ${fmt(x.devices)} devices`)
                  .join(' · ')
              : 'No registered push endpoints recorded',
            'Mobile application device registry',
          ],
        ]),
        sourceNote(
          'Engagement metrics combine study-session records, OTT watch/download ledgers, stream view counters, and assessment results. Channel live-presence split is not available; mobile device registrations reflect opt-in push endpoints only.',
        ),

        // 4. Traffic
        heading('4. Traffic and Media Delivery'),
        kpiTable([
          [
            'Total application requests',
            u.totalApplicationRequests,
            'Application Delivery request telemetry',
          ],
          [
            'Data delivered today (downloads)',
            `${fmtDec(m.downloadGbToday)} GB`,
            'Object Storage / Media Delivery',
          ],
          [
            'Data delivered this month (downloads)',
            `${fmtDec(m.downloadGbMonth)} GB`,
            'Object Storage / Media Delivery',
          ],
          [
            'Data delivered (all-time downloads)',
            `${fmtDec(m.downloadGbAllTime)} GB`,
            'Object Storage / Media Delivery',
          ],
          [
            'Video-streaming traffic (bytes)',
            u.videoStreamingTrafficBytes,
            'Media Delivery Network telemetry',
          ],
          [
            'Download traffic (month)',
            `${fmt(m.downloadsMonth || g.downloadsMonth)} files · ${fmtDec(m.downloadGbMonth)} GB`,
            'Object Storage / Media Delivery',
          ],
          [
            'Application and static-asset traffic',
            u.applicationStaticAssetTraffic,
            'Application Delivery telemetry',
          ],
          ['Cache-hit percentage', u.cacheHitPercentage, 'Media Delivery Network'],
          [
            'Cached versus origin-delivered traffic',
            u.cachedVersusOriginTraffic,
            'Media Delivery Network',
          ],
          [
            'Peak requests per second',
            u.peakRequestsPerSecond,
            'Application Delivery telemetry',
          ],
        ]),
        heading('4.1 Traffic by institution (month)', HeadingLevel.HEADING_2),
        simpleTable(
          ['Institution', 'Downloads', 'Data (GB)', 'Watch (h)'],
          (m.trafficByInstitutionMonth || []).slice(0, 15).map((r) => [
            (r.name || '').slice(0, 48),
            fmt(r.downloads),
            fmtDec(r.downloadGb),
            fmtDec(r.watchHours),
          ]),
        ),
        new Paragraph({ children: [], pageBreakBefore: true }),
        heading('4.2 Most consumed content', HeadingLevel.HEADING_2),
        p('Top titles by recorded watch time', { bold: true, size: 19, after: 80 }),
        simpleTable(
          ['Title', 'Watch (h)', 'Viewers', 'Play records'],
          (m.topWatchedContent || []).slice(0, 8).map((r) => [
            (r.title || '').slice(0, 48),
            fmtDec(r.watchHours),
            fmt(r.uniqueViewers),
            fmt(r.playRecords),
          ]),
        ),
        p('Top titles by downloads', {
          bold: true,
          size: 19,
          after: 80,
          before: 200,
        }),
        simpleTable(
          ['Title', 'Downloads', 'Data (GB)', 'Users'],
          (m.topDownloadedContent || []).slice(0, 8).map((r) => [
            (r.title || '').slice(0, 48),
            fmt(r.downloads),
            fmtDec(r.gb),
            fmt(r.uniqueUsers),
          ]),
        ),
        sourceNote(
          'Verified delivery volumes reflect download entitlement bytes stored in Data Services. Byte-level streaming, Application Delivery request volume, and Media Delivery Network cache statistics are not available for this reporting period.',
        ),

        // 5. Reliability
        heading('5. Reliability'),
        kpiTable([
          [
            'Platform availability',
            u.platformAvailabilityTelemetry,
            'Application Delivery health',
          ],
          ['Average response time', u.averageResponseTime, 'Application Server telemetry'],
          ['p95 response time', u.p95ResponseTime, 'Application Server telemetry'],
          [
            'Successful-request percentage',
            u.successfulRequestPercentage,
            'Application Delivery health',
          ],
          ['Error rate', u.errorRate, 'Application Delivery health'],
          [
            'Playback-success percentage',
            u.playbackSuccessPercentage,
            'Media playback quality telemetry',
          ],
          ['Video startup time', u.videoStartupTime, 'Media playback quality telemetry'],
          ['Buffering rate', u.bufferingRate, 'Media playback quality telemetry'],
          [
            'Failed playback count',
            u.failedPlaybackCount,
            'Media playback quality telemetry',
          ],
          [
            'Failed download count',
            u.failedDownloadCount,
            'Media Delivery download telemetry',
          ],
        ]),
        p(
          'Service-health summary: Application Delivery and Media Delivery Network reliability indicators (availability, latency percentiles, error rates, and playback quality) are not present as verified production telemetry for this reporting period. Operational continuity is monitored through Application Server and Data Services processes; quantified SLO figures will appear here once validated instrumentation is in place.',
          { size: 19, after: 160 },
        ),
        sourceNote(
          'No verified Application Delivery or Media Quality telemetry stores were available for this export.',
        ),

        // 6. Capacity
        heading('6. Capacity'),
        kpiTable([
          [
            'Current concurrent load',
            u.concurrentUsers,
            'Live concurrency telemetry',
          ],
          [
            'Peak concurrent load',
            u.peakConcurrency,
            'Live concurrency telemetry',
          ],
          [
            'Verified safe capacity',
            CAP,
            'Formal load-validation programme',
          ],
          ['Capacity utilization', CAP, 'Formal load-validation programme'],
          ['Remaining headroom', CAP, 'Formal load-validation programme'],
          [
            'Warning and critical thresholds',
            CAP,
            'Formal load-validation programme',
          ],
        ]),
        p(
          'Observed month-to-date demand (for context, not capacity limits): combined login activity today ' +
            `${fmt(a.combinedLoginToday)}; media DAU ${fmt(a.ottDau)}; downloads this month ${fmt(g.downloadsMonth)} (${fmtDec(m.downloadGbMonth)} GB).`,
          { size: 19, after: 120 },
        ),
        sourceNote(
          'Capacity figures require an independently verified load-test baseline. None is recorded for this reporting period.',
        ),

        // 7. Institution summary
        heading('7. Institution-Level Summary'),
        kpiTable([
          ['Total institutions', fmt(inst.total), 'Institution registry'],
          [
            'Active institutions (month)',
            fmt(inst.activeThisMonth),
            'Institution + engagement rollup',
          ],
        ]),
        p(
          'The table below summarises adoption for the most engaged institutions this month. Concurrent users/viewers at institution level are not available without live presence telemetry.',
          { size: 19, after: 140 },
        ),
        simpleTable(
          [
            'Institution',
            'Users',
            'Active',
            'Downloads',
            'GB',
            'Watch h',
            'Exams',
          ],
          (g.mostActiveInstitutions || []).slice(0, 18).map((r) => [
            (r.name || '').slice(0, 36),
            fmt(r.users),
            fmt(r.activeUsersMonth),
            fmt(r.downloadsMonth),
            fmtDec(r.downloadGbMonth, 1),
            fmtDec(r.watchHoursMonth, 1),
            fmt(r.examAttemptsMonth || 0),
          ]),
        ),
        p(
          'Adoption trend (month): new accounts ' +
            `${fmt(a.newAccountsMonth)}; login MAU ${fmt(a.combinedLoginMonth)}; media MAU ${fmt(a.ottMau)}; active institutions ${fmt(inst.activeThisMonth)} of ${fmt(inst.total)}.`,
          { size: 19, before: 160, after: 120 },
        ),
        sourceNote(
          'Per-institution users combine User records linked to the institution and Teacher records linked through the institution administrator. Downloads and watch time roll up from Media Delivery ledgers. Examination attempts this month were nil across the platform.',
        ),

        // 8. Definitions
        heading('8. Metric Definitions'),
        simpleTable(
          ['Term', 'Definition used in this report'],
          [
            [
              'Total users',
              'Combined count of User registry accounts and Teacher registry accounts that can authenticate to the platform.',
            ],
            [
              'Online now',
              'Count of users with a verified live presence signal at report generation. Not available unless presence telemetry exists.',
            ],
            [
              'Active users',
              'Login-active: distinct accounts with a successful authentication timestamp in the period. Media-active: distinct accounts with OTT engagement on the relevant IST day(s).',
            ],
            [
              'Concurrent users',
              'Distinct authenticated users simultaneously present on the platform within a short time window. Requires live concurrency telemetry.',
            ],
            [
              'Concurrent viewers',
              'Distinct users simultaneously consuming video through Media Delivery. Requires live media concurrency telemetry.',
            ],
            [
              'Session',
              'A recorded study-session interval in the study-session ledger (start/end with duration). Distinct from authentication sessions used for single-device login control.',
            ],
            [
              'Peak concurrency',
              'Highest verified concurrent-user count observed in the reporting period, with the IST timestamp of that peak.',
            ],
            [
              'Data delivered',
              'Aggregate bytes associated with completed download entitlements in Object Storage / Media Delivery records. Streaming byte volume is reported separately when Media Delivery Network telemetry is available.',
            ],
            [
              'Availability',
              'Share of time Application Delivery successfully served the platform within the reporting period, per verified health telemetry.',
            ],
            [
              'Capacity utilization',
              'Current or peak concurrent load divided by verified safe capacity from a formal load-validation programme.',
            ],
          ],
        ),

        new Paragraph({ spacing: { before: 400 }, children: [] }),
        heading('Document control'),
        simpleTable(
          ['Item', 'Value'],
          [
            ['Title', 'Vishwam LMS – Platform Intelligence Report'],
            ['Reporting period', periodLabel],
            ['Generated', meta.generatedAtIst],
            ['Last data update', meta.lastDataUpdateIst],
            ['Audience', 'External client stakeholders'],
            ['Data principle', 'Verified production metrics only; no estimates or placeholders'],
          ],
        ),
        p(
          'End of report.',
          { align: AlignmentType.CENTER, color: MUTED, size: 18, before: 400 },
        ),
      ],
    },
  ],
});

const outDir = path.join(root, 'reports');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(
  outDir,
  `Vishwam-LMS-Platform-Intelligence-Report-${meta.reportingDayIst}.docx`,
);

const buffer = await Packer.toBuffer(doc);
fs.writeFileSync(outFile, buffer);
console.log(outFile);
