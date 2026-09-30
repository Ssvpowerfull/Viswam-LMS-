import * as XLSX from "xlsx";
import {
  displayValue,
  labelizeKey,
  scalarMetricEntries,
  type PlatformIntelligenceReport,
} from "@/lib/super-admin/platform-intelligence";

/** Platform Intelligence exports — same conventions as the Module Usage report:
 * a title block, the report period, a generated stamp, then per-section metric rows. */

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvEscape).join(",");
}

const SECTIONS: Array<[keyof PlatformIntelligenceReport, string]> = [
  ["users", "Users"],
  ["presence", "Presence (live)"],
  ["playback", "Playback (live)"],
  ["engagement", "OTT engagement"],
  ["traffic", "Traffic"],
  ["capacity", "Capacity"],
];

function sectionRows(report: PlatformIntelligenceReport): { section: string; rows: string[][] }[] {
  return SECTIONS.map(([key, label]) => ({
    section: label,
    rows: scalarMetricEntries(report[key] as Record<string, unknown>).map(([metricKey, metric]) => [
      labelizeKey(metricKey),
      displayValue(metric),
      metric.definition || "",
    ]),
  }));
}

function reliabilityRows(report: PlatformIntelligenceReport): string[][] {
  return Object.entries(report.reliability || {})
    .filter(([key]) => key !== "_meta")
    .map(([service, block]) => {
      const b = block as { currentStatus?: { display?: unknown } };
      return [labelizeKey(service), String(b?.currentStatus?.display ?? "—")];
    });
}

export function buildPlatformIntelligenceCsv(report: PlatformIntelligenceReport): string {
  const lines: string[] = [
    csvRow(["Viswam LMS — Platform intelligence report"]),
    csvRow(["Report period", report.range.label]),
    csvRow(["Generated", new Date().toISOString()]),
    "",
    csvRow(["Executive snapshot"]),
    csvRow(["Metric", "Value"]),
    csvRow(["Total users", displayValue(report.snapshot.totalUsers)]),
    csvRow(["Online now", displayValue(report.snapshot.onlineNow)]),
    csvRow(["Concurrent viewers", displayValue(report.snapshot.concurrentViewers)]),
    csvRow(["Active today", displayValue(report.snapshot.activeToday)]),
    csvRow(["Institutions onboarded", displayValue(report.snapshot.institutionsOnboarded)]),
    csvRow(["Peak concurrency", displayValue(report.snapshot.peakConcurrency)]),
    csvRow(["Availability", displayValue(report.snapshot.availability)]),
  ];

  for (const { section, rows } of sectionRows(report)) {
    lines.push("", csvRow([section]), csvRow(["Metric", "Value", "Definition"]));
    for (const row of rows) lines.push(csvRow(row));
  }

  lines.push("", csvRow(["Reliability"]), csvRow(["Service", "Status"]));
  for (const row of reliabilityRows(report)) lines.push(csvRow(row));

  const institutions = report.institutions?.institutions || [];
  if (institutions.length) {
    lines.push(
      "",
      csvRow(["Institutions"]),
      csvRow(["Name", "Code", "Active", "Users", "Online", "Watch time (s)", "Downloads"]),
    );
    for (const inst of institutions) {
      lines.push(
        csvRow([
          inst.name,
          inst.code,
          inst.isActive ? "Yes" : "No",
          inst.totalUsers,
          inst.onlineUsers,
          inst.watchTimeSeconds,
          inst.downloads,
        ]),
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

export function buildPlatformIntelligenceWorkbook(report: PlatformIntelligenceReport): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const snapshotRows: (string | number)[][] = [
    ["Viswam LMS — Platform intelligence report"],
    ["Report period", report.range.label],
    ["Generated", new Date().toISOString()],
    [],
    ["Metric", "Value"],
    ["Total users", displayValue(report.snapshot.totalUsers)],
    ["Online now", displayValue(report.snapshot.onlineNow)],
    ["Concurrent viewers", displayValue(report.snapshot.concurrentViewers)],
    ["Active today", displayValue(report.snapshot.activeToday)],
    ["Institutions onboarded", displayValue(report.snapshot.institutionsOnboarded)],
    ["Peak concurrency", displayValue(report.snapshot.peakConcurrency)],
    ["Availability", displayValue(report.snapshot.availability)],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(snapshotRows), "Snapshot");

  for (const { section, rows } of sectionRows(report)) {
    const sheetRows: (string | number)[][] = [["Metric", "Value", "Definition"], ...rows];
    const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
    sheet["!autofilter"] = { ref: `A1:C${Math.max(1, rows.length + 1)}` };
    XLSX.utils.book_append_sheet(wb, sheet, section.slice(0, 31));
  }

  const reliability = reliabilityRows(report);
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["Service", "Status"], ...reliability]),
    "Reliability",
  );

  const institutions = report.institutions?.institutions || [];
  if (institutions.length) {
    const instRows: (string | number)[][] = [
      ["Name", "Code", "Active", "Users", "Online", "Watch time (s)", "Downloads"],
      ...institutions.map((inst) => [
        inst.name,
        inst.code,
        inst.isActive ? "Yes" : "No",
        inst.totalUsers,
        inst.onlineUsers,
        inst.watchTimeSeconds,
        inst.downloads,
      ]),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(instRows);
    sheet["!autofilter"] = { ref: `A1:G${Math.max(1, institutions.length + 1)}` };
    XLSX.utils.book_append_sheet(wb, sheet, "Institutions");
  }

  return wb;
}

export function platformIntelligenceReportFilename(range: { start: string; period: string }, ext: "csv" | "xlsx"): string {
  const day = range.start?.slice(0, 10) || "report";
  return `platform-intelligence-${range.period}-${day}.${ext}`;
}
