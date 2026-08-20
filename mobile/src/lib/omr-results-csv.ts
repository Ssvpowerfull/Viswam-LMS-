import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import type { OmrSheetResult } from '@/src/lib/omr-api';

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

export type OmrSubjectMark = { obtained: number; total: number };

export function subjectsFromResults(
  results: OmrSheetResult[],
  fallback: string[] = [],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const add = (label?: string) => {
    const subject = String(label || '').trim();
    if (!subject || seen.has(subject)) return;
    seen.add(subject);
    ordered.push(subject);
  };
  for (const row of results) {
    for (const subject of Object.keys(row.subjectMarks || {})) add(subject);
  }
  for (const subject of fallback) add(subject);
  return ordered;
}

function subjectCell(row: OmrSheetResult, subject: string): string {
  const marks = row.subjectMarks?.[subject];
  if (!marks) return '';
  return excelSafeScoreFraction(marks.obtained, marks.total);
}

export function buildOmrResultsCsv(
  results: OmrSheetResult[],
  opts: { assessmentName?: string; subjects?: string[] } = {},
): string {
  const subjects = opts.subjects?.length ? opts.subjects : subjectsFromResults(results);
  const lines: string[] = [
    csvRow(['Assessment:', opts.assessmentName || 'OMR results']),
    '',
    csvRow([
      'S.NO',
      'Student',
      'Roll Number',
      'School',
      'Class',
      'Section',
      ...subjects,
      'Total Marks',
      '%',
      'Rank Section',
      'Rank Class',
      'Rank School',
      'Status',
    ]),
  ];

  results.forEach((row, idx) => {
    lines.push(
      csvRow([
        idx + 1,
        row.studentName || '',
        row.rollNumber || '',
        row.schoolName || '',
        row.classNumber || '',
        row.section || '',
        ...subjects.map((subject) => subjectCell(row, subject)),
        row.totalMarks != null
          ? excelSafeScoreFraction(row.marksObtained ?? 0, row.totalMarks)
          : row.marksObtained ?? '',
        row.percentage ?? '',
        row.rankSection ?? '',
        row.rankClass ?? '',
        row.rankSchool ?? '',
        row.status || '',
      ]),
    );
  });

  return `${lines.join('\n')}\n`;
}

export function omrResultsCsvFilename(assessmentName?: string): string {
  return `${(assessmentName || 'omr-results').replace(/[^a-z0-9-]+/gi, '_')}.csv`;
}

export async function downloadOmrResultsCsv(
  results: OmrSheetResult[],
  opts: { assessmentName?: string; subjects?: string[] } = {},
): Promise<void> {
  const filename = omrResultsCsvFilename(opts.assessmentName);
  const content = buildOmrResultsCsv(results, opts);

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

  await saveCsvToDevice(filename, content, 'Save OMR results', 'share');
}
