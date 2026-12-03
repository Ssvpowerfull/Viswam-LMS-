import {
  formatDataSize,
  formatMonthKey,
  type InactiveOttUsersReport,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
  type SchoolOttUserUsageRow,
  type SchoolOttWatchLogRow,
  type SchoolsOttUsageAnalytics,
} from "@/lib/super-admin/school-ott-analytics";

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvEscape).join(",");
}

export function slugifyReportName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "school"
  );
}

function formatWhen(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

function formatLastVideo(
  ref?: { title?: string; at?: string } | null,
): string {
  if (!ref?.title) return "";
  const when = formatWhen(ref.at);
  return when ? `${ref.title} (${when})` : ref.title;
}

function bytesToGbNumber(bytes: number): number {
  return Number(((Number(bytes) || 0) / 1024 ** 3).toFixed(2));
}

function userIdentity(row: SchoolOttUserUsageRow): string {
  return row.email || row.username || "";
}

function userUsageSectionLines(
  title: string,
  users: SchoolOttUserUsageRow[],
  identityHeader: string,
): string[] {
  const lines: string[] = [csvRow([title]), csvRow([
    "Name",
    "Username/Email",
    identityHeader,
    "Products Access",
    "Last Login",
    "No. of days active (≥10 min)",
    "Total Watch Time (min)",
    "EXE Watch Time (min)",
    "APK Watch Time (min)",
    "Videos Started",
    "Videos Completed",
    "Completion Rate %",
    "Last Watched Video",
    "Last Watched At",
    "Total Stream Views",
    "Month Downloads (count)",
    "All-time Downloads (count)",
    "Month Downloads (GB)",
    "All-time Downloads (GB)",
  ])];

  for (const u of users) {
    lines.push(
      csvRow([
        u.name,
        userIdentity(u),
        u.role === "admin"
          ? "School login"
          : identityHeader === "Subjects Taught"
          ? (u.subjects || []).join(", ")
          : u.classAndSection ||
            u.assignedClass?.name ||
            [u.assignedClass?.classNumber, u.assignedClass?.section].filter(Boolean).join("-") ||
            "",
        (u.products || []).join(", "),
        formatWhen(u.lastLoginAt),
        u.daysActiveOver10Min ?? 0,
        u.totalWatchMinutes ?? 0,
        u.exeWatchMinutes ?? 0,
        u.apkWatchMinutes ?? 0,
        u.videosStarted ?? 0,
        u.videosCompleted ?? 0,
        u.completionRate ?? 0,
        u.lastWatchedTitle || "",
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
    csvRow(["Watch Log"]),
    csvRow(["Name", "Role", "Video Title", "Watch Time (min)", "Progress %", "Completed (Y/N)", "Last Watched At"]),
  ];
  for (const r of rows) {
    lines.push(
      csvRow([
        r.name,
        r.role,
        r.videoTitle,
        r.watchMinutes ?? 0,
        r.progressPercent ?? 0,
        r.completed ? "Y" : "N",
        formatWhen(r.lastWatchedAt),
      ]),
    );
  }
  return lines;
}

/** Column order matches the super-admin OTT report format. */
const SCHOOL_BREAKDOWN_HEADERS = [
  "School",
  "Products Access",
  "Month",
  "Downloaded GB",
  "No. of days active (≥10 min)",
  "No. of videos downloaded",
  "No. of videos streamed",
  "Downloads in report month",
  "Total stream views",
  "Watch time (minutes)",
  "MAU",
  "WAU",
  "DAU",
  "All-time download GB",
];

export function buildSchoolsBreakdownCsv(
  analytics: SchoolsOttUsageAnalytics,
  schools: SchoolOttUsageRow[],
): string {
  const monthLabel = formatMonthKey(analytics.monthKey);
  const lines: string[] = [
    csvRow(["Viswam LMS — OTT school breakdown"]),
    csvRow(["Report period", monthLabel, analytics.monthKey]),
    csvRow(["Generated", new Date().toISOString()]),
    "",
    csvRow(SCHOOL_BREAKDOWN_HEADERS),
  ];

  for (const row of schools) {
    lines.push(
      csvRow([
        row.schoolName,
        (row.products || []).join(", "),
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
      ]),
    );
  }

  const platform = analytics.platform;
  if (platform) {
    lines.push("");
    lines.push(csvRow(["Platform totals"]));
    lines.push(
      csvRow([
        "All schools",
        "",
        monthLabel,
        platform.monthGB,
        platform.daysActiveOver10Min ?? 0,
        "",
        "",
        platform.monthDownloads,
        platform.totalStreams,
        platform.totalWatchMinutes,
        platform.mau ?? 0,
        platform.wau ?? 0,
        platform.dau ?? 0,
        platform.totalGB,
      ]),
    );
  }

  for (const row of schools) { if (row.streamHistoryNote) lines.push(csvRow([row.schoolName, "Stream history", row.streamHistoryNote])); }
  return `${lines.join("\n")}\n`;
}

export function buildSchoolDetailReportCsv(
  detail: SchoolOttUsageDetail,
  opts?: {
    users?: SchoolOttUserUsageRow[];
    watchLog?: SchoolOttWatchLogRow[];
  },
): string {
  const monthLabel = formatMonthKey(detail.monthKey);
  const s = detail.summary;
  const lines: string[] = [
    csvRow(["Viswam LMS — OTT school report"]),
    csvRow(["School", detail.schoolName]),
    csvRow(["Report period", monthLabel, detail.monthKey]),
    csvRow(["Generated", new Date().toISOString()]),
    "",
    csvRow(["Summary"]),
    csvRow(["Metric", "Value"]),
    csvRow(["Downloaded GB", s.monthGB ?? Number((s.monthBytes / 1024 ** 3).toFixed(2))]),
    csvRow(["No. of days active (≥10 min)", s.daysActiveOver10Min ?? 0]),
    csvRow(["No. of videos downloaded", s.uniqueDownloadedVideos]),
    csvRow(["No. of videos streamed", s.uniqueStreamedVideos]),
    csvRow(["Last video streamed", formatLastVideo(s.lastVideoStreamed)]),
    csvRow(["Last video downloaded", formatLastVideo(s.lastVideoDownloaded)]),
    csvRow(["Downloads in report month", s.monthDownloads]),
    csvRow(["MAU", s.mau ?? 0]),
    csvRow(["WAU", s.wau ?? 0]),
    csvRow(["DAU", s.dau ?? 0]),
    csvRow(["Total stream views", s.totalStreams]),
    csvRow(["Stream history", s.streamHistoryNote || "All retained counts attributed to the report month"]),
    csvRow(["Watch time (minutes)", s.watchMinutes]),
    csvRow(["All-time download GB", s.totalGB ?? Number((s.totalBytes / 1024 ** 3).toFixed(2))]),
    csvRow(["Month downloads (files)", s.monthDownloads]),
    "",
    csvRow(["Downloaded videos"]),
    csvRow([
      "Video title",
      "Month downloads",
      "Month data",
      "Last downloaded",
      "Avg % watched",
      "Viewers",
    ]),
  ];

  for (const v of detail.downloadedVideos) {
    lines.push(
      csvRow([
        v.title,
        v.monthDownloadCount,
        formatDataSize(v.monthBytes),
        formatWhen(v.lastDownloadedAt),
        v.avgPercentWatched ?? "",
        v.viewerCount ?? 0,
      ]),
    );
  }

  lines.push("");
  lines.push(csvRow(["Streamed videos"]));
  lines.push(
    csvRow(["Video title", "Stream views", "Last streamed", "Avg % watched", "Viewers"]),
  );

  for (const v of detail.streamedVideos) {
    lines.push(
      csvRow([
        v.title,
        v.streamViews,
        formatWhen(v.lastStreamedAt),
        v.avgPercentWatched ?? "",
        v.viewerCount ?? 0,
      ]),
    );
  }

  if (opts?.users || opts?.watchLog) {
    const users = opts?.users || [];
    const schoolLogins = users.filter((u) => u.role === "admin");
    const students = users.filter((u) => u.role === "student");
    const teachers = users.filter((u) => u.role === "teacher");
    const watchLog = opts?.watchLog || [];

    lines.push("");
    lines.push(...userUsageSectionLines("School login", schoolLogins, "Login type"));
    lines.push("");
    lines.push(...userUsageSectionLines("Students", students, "Class & Section"));
    lines.push("");
    lines.push(...userUsageSectionLines("Teachers", teachers, "Subjects Taught"));
    lines.push("");
    lines.push(...watchLogSectionLines(watchLog));
  }

  return `${lines.join("\n")}\n`;
}

export function buildInactiveUsersCsv(report: InactiveOttUsersReport): string {
  const threshold =
    report.inactiveDays === 15 ? "Inactive ≥ 15 days" : "Inactive ≥ 1 week";
  const lines: string[] = [
    csvRow(["Inactive users report"]),
    csvRow(["Threshold", threshold, `${report.inactiveDays} days`]),
    csvRow(["Cutoff (UTC)", report.since]),
    csvRow(["Enrolled users", report.totalEnrolled]),
    csvRow(["Inactive users", report.inactiveCount]),
    "",
    csvRow([
      "Name",
      "Role",
      "School",
      "Email",
      "Username",
      "Last OTT activity",
      "Days inactive",
      "Last login",
      "Never active",
    ]),
  ];
  for (const u of report.users) {
    lines.push(
      csvRow([
        u.name,
        u.role,
        u.schoolName,
        u.email,
        u.username || "",
        u.neverActive ? "Never" : formatWhen(u.lastActiveAt),
        u.neverActive ? "" : u.daysInactive ?? "",
        formatWhen(u.lastLoginAt),
        u.neverActive ? "Yes" : "No",
      ]),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function downloadCsvFile(filename: string, content: string): void {
  void import("@/lib/desktop/save-report-file").then(({ saveReportFile }) =>
    saveReportFile(filename, content),
  );
}

/** Desktop-friendly async save (shows native Save dialog in EXE). */
export async function saveCsvReportFile(
  filename: string,
  content: string,
): Promise<{ ok: boolean; cancelled?: boolean; message?: string }> {
  const { saveReportFile } = await import("@/lib/desktop/save-report-file");
  return saveReportFile(filename, content);
}
