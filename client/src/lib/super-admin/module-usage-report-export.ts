import * as XLSX from "xlsx";
import type { ModuleUsageSummary, ModuleUsageUserRow } from "@/lib/super-admin/module-usage";

/**
 * Module Usage report exports — same conventions as the OTT analytics reports
 * (`analytics-report-csv.ts` / `analytics-report-xlsx.ts`): a title block, the
 * report period, a generated stamp, then the data rows.
 */

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvEscape).join(",");
}

function formatWhen(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

const MODULE_HEADERS = [
  "Module",
  "Active seconds",
  "Active minutes",
  "Duration",
  "Sessions",
  "Active users",
  "% of tracked time",
  "Mobile seconds", "Desktop seconds", "Web seconds", "Unspecified seconds",
];

const USER_HEADERS = [
  "Name",
  "Username",
  "Email",
  "Role",
  "School",
  "Total duration",
  "Active minutes",
  "Sessions",
  "Most used module",
  "Last active",
  "Mobile seconds", "Desktop seconds", "Web seconds", "Unspecified seconds",
];

function platformCells(row: { totalActiveSeconds: number; platformSeconds?: { mobile: number; desktop: number; web: number; unknown: number } }): number[] {
  const p = row.platformSeconds;
  return [p?.mobile || 0, p?.desktop || 0, p?.web || 0, p?.unknown ?? row.totalActiveSeconds];
}

function summaryHeaderLines(summary: ModuleUsageSummary): string[] {
  return [
    csvRow(["Viswam LMS — Module usage report"]),
    csvRow(["Report period", summary.from, summary.to, summary.timezone]),
    csvRow(["Generated", new Date().toISOString()]),
    "",
    csvRow(["Summary"]),
    csvRow(["Metric", "Value"]),
    csvRow(["Total tracked time", summary.formattedDuration]),
    csvRow(["Total active seconds", summary.totalActiveSeconds]),
    csvRow(["Active users", summary.activeUsers]),
    csvRow(["Average per active user", summary.avgFormattedDurationPerActiveUser]),
    csvRow(["Most used module", summary.mostUsedModule?.moduleName || ""]),
    "",
  ];
}

export function buildModuleUsageCsv(
  summary: ModuleUsageSummary,
  users: ModuleUsageUserRow[] = [],
): string {
  const lines: string[] = [
    ...summaryHeaderLines(summary),
    csvRow(["Modules"]),
    csvRow(MODULE_HEADERS),
  ];

  for (const m of summary.modules) {
    lines.push(
      csvRow([
        m.moduleName,
        m.totalActiveSeconds,
        m.totalActiveMinutes,
        m.formattedDuration,
        m.sessionCount,
        m.activeUsers,
        m.percentageOfTrackedTime,
        ...platformCells(m),
      ]),
    );
  }

  if (users.length) {
    lines.push("");
    lines.push(csvRow(["Users"]));
    lines.push(csvRow(USER_HEADERS));
    for (const u of users) {
      lines.push(
        csvRow([
          u.fullName,
          u.username,
          u.email,
          u.userRole,
          u.schoolName,
          u.formattedDuration,
          u.totalActiveMinutes,
          u.sessionCount,
          u.mostUsedModule?.moduleName || "",
          formatWhen(u.lastActiveAt),
          ...platformCells(u),
        ]),
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

export function buildModuleUsageWorkbook(
  summary: ModuleUsageSummary,
  users: ModuleUsageUserRow[] = [],
): XLSX.WorkBook {
  const summaryRows: (string | number)[][] = [
    ["Viswam LMS — Module usage report"],
    ["Report period", summary.from, summary.to, summary.timezone],
    ["Generated", new Date().toISOString()],
    [],
    ["Metric", "Value"],
    ["Total tracked time", summary.formattedDuration],
    ["Total active seconds", summary.totalActiveSeconds],
    ["Active users", summary.activeUsers],
    ["Average per active user", summary.avgFormattedDurationPerActiveUser],
    ["Most used module", summary.mostUsedModule?.moduleName || ""],
  ];

  const moduleRows: (string | number)[][] = [
    MODULE_HEADERS,
    ...summary.modules.map((m) => [
      m.moduleName,
      m.totalActiveSeconds,
      m.totalActiveMinutes,
      m.formattedDuration,
      m.sessionCount,
      m.activeUsers,
      m.percentageOfTrackedTime,
        ...platformCells(m),
    ]),
  ];

  const userRows: (string | number)[][] = [
    USER_HEADERS,
    ...users.map((u) => [
      u.fullName,
      u.username,
      u.email,
      u.userRole,
      u.schoolName,
      u.formattedDuration,
      u.totalActiveMinutes,
      u.sessionCount,
      u.mostUsedModule?.moduleName || "",
      formatWhen(u.lastActiveAt),
          ...platformCells(u),
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), "Summary");

  const moduleSheet = XLSX.utils.aoa_to_sheet(moduleRows);
  moduleSheet["!autofilter"] = { ref: `A1:K${Math.max(1, summary.modules.length + 1)}` };
  XLSX.utils.book_append_sheet(wb, moduleSheet, "Modules");

  if (users.length) {
    const userSheet = XLSX.utils.aoa_to_sheet(userRows);
    userSheet["!autofilter"] = { ref: `A1:N${Math.max(1, users.length + 1)}` };
    XLSX.utils.book_append_sheet(wb, userSheet, "Users");
  }

  return wb;
}

export function moduleUsageReportFilename(from: string, to: string, ext: "csv" | "xlsx"): string {
  const period = from === to ? from : `${from}-to-${to}`;
  return `module-usage-${period}.${ext}`;
}
