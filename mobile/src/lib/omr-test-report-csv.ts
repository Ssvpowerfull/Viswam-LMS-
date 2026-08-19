import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import type { OmrTestReport } from '@/src/lib/omr-api';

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
 * Total Marks/%/Rank — same layout teachers already fill in by hand. */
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

export async function downloadOmrTestReportCsv(report: OmrTestReport): Promise<void> {
  const filename = omrTestReportCsvFilename(report);
  const content = buildOmrTestReportCsv(report);

  if (Platform.OS === 'web') {
    const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  await saveCsvToDevice(filename, content, 'Save test report', 'share');
}
