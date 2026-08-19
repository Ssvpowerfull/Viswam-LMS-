import { downloadTextFile } from '@/lib/download-text-file';
import type { OmrTestReport } from '@/lib/omr-api';

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvEscape).join(',');
}

/** Excel treats bare 8/80 as a date (Aug-80). Force text while keeping score/total display. */
function excelSafeScoreFraction(obtained: number, total: number): string {
  return `="${obtained}/${total}"`;
}

/** Builds a CSV matching the paper test-tracking sheet: Test Name/Program
 * header, then one row per student with a mark column per subject plus
 * Total Marks/%/Rank — mirrors mobile's buildOmrTestReportCsv. */
export function buildOmrTestReportCsv(report: OmrTestReport): string {
  const subjectTotals = report.subjects.map((subject) => {
    const total = report.rows.find((row) => row.marks[subject]?.total)?.marks[subject]?.total;
    return total ? `${subject} (${total})` : subject;
  });

  const lines: string[] = [
    csvRow(['Assessment:', report.name]),
    csvRow(['Test Name:', report.testName]),
    csvRow(['Program:', report.program]),
    csvRow(['Class:', report.classNumber]),
    '',
    csvRow(['S.NO', 'Roll Number', 'Student', ...subjectTotals, 'Total Marks', '%', 'Test Rank']),
  ];

  report.rows.forEach((row, idx) => {
    lines.push(
      csvRow([
        idx + 1,
        row.rollNumber || '',
        row.studentName || '',
        ...report.subjects.map((subject) => {
          const marks = row.marks[subject];
          if (!marks) return '';
          return excelSafeScoreFraction(marks.obtained, marks.total);
        }),
        row.totalPossible
          ? excelSafeScoreFraction(row.total, row.totalPossible)
          : row.total,
        row.percentage,
        row.rank,
      ]),
    );
  });

  return `${lines.join('\n')}\n`;
}

export function omrTestReportCsvFilename(report: OmrTestReport): string {
  const base = report.name || [report.testName, report.program, report.classNumber].filter(Boolean).join('-');
  return `${(base || 'test-report').replace(/[^a-z0-9-]+/gi, '_')}.csv`;
}

export async function downloadOmrTestReportCsv(report: OmrTestReport): Promise<{ ok: boolean; cancelled?: boolean; message?: string }> {
  const filename = omrTestReportCsvFilename(report);
  const content = buildOmrTestReportCsv(report);
  return downloadTextFile(filename, `﻿${content}`);
}
