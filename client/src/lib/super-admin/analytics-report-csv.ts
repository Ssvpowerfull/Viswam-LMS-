import {
  formatDataSize,
  formatMonthKey,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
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
    csvRow([
      "School",
      "Month",
      "Downloaded this month",
      "Month downloads (files)",
      "Total streams",
      "Watch time (minutes)",
      "All-time downloads",
      "All-time download count",
    ]),
  ];

  for (const row of schools) {
    lines.push(
      csvRow([
        row.schoolName,
        monthLabel,
        formatDataSize(row.monthBytes),
        row.monthDownloads,
        row.totalStreams,
        row.watchMinutes,
        formatDataSize(row.totalBytes),
        row.totalDownloads,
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

  return `${lines.join("\n")}\n`;
}

function formatWhen(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

export function buildSchoolDetailReportCsv(detail: SchoolOttUsageDetail): string {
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
    csvRow(["Downloaded this month", formatDataSize(s.monthBytes)]),
    csvRow(["Month downloads (files)", s.monthDownloads]),
    csvRow(["Unique downloaded videos", s.uniqueDownloadedVideos]),
    csvRow(["Total stream views", s.totalStreams]),
    csvRow(["Unique streamed videos", s.uniqueStreamedVideos]),
    csvRow(["Watch time (minutes)", s.watchMinutes]),
    csvRow(["All-time downloads", formatDataSize(s.totalBytes)]),
    csvRow(["All-time download count", s.totalDownloads]),
    "",
    csvRow(["Downloaded videos"]),
    csvRow([
      "Video title",
      "Content ID",
      "Month downloads",
      "Month data",
      "All-time downloads",
      "All-time data",
      "Last downloaded",
    ]),
  ];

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

  lines.push("");
  lines.push(csvRow(["Streamed videos"]));
  lines.push(csvRow(["Video title", "Content ID", "Stream views", "Last streamed"]));

  for (const v of detail.streamedVideos) {
    lines.push(
      csvRow([v.title, v.contentId, v.streamViews, formatWhen(v.lastStreamedAt)]),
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
