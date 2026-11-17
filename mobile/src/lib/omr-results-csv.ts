import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import type { OmrLeaderboard, OmrLeaderboardEntry, OmrSheetResult } from '@/src/lib/omr-api';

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

function markedOptionsCell(value: unknown): string {
  const list = Array.isArray(value) ? value : value == null || value === '' ? [] : [value];
  return [...new Set(list.map((item) => String(item || '').trim().toUpperCase()).filter((item) => /^[A-D]$/.test(item)))]
    .sort()
    .join(', ');
}

function responseQuestionNumbers(results: OmrSheetResult[], questionCount?: number): number[] {
  let max = Number(questionCount) || 0;
  for (const row of results) {
    for (const key of Object.keys(row.answers || {})) {
      const number = Number(key);
      if (Number.isFinite(number) && number > max) max = number;
    }
  }
  if (max < 1) return [];
  return Array.from({ length: max }, (_, index) => index + 1);
}

export function buildOmrResultsCsv(
  results: OmrSheetResult[],
  opts: {
    assessmentName?: string;
    subjects?: string[];
    resultFormat?: 'marks' | 'responses';
    questionCount?: number;
  } = {},
): string {
  if (opts.resultFormat === 'responses') {
    const questions = responseQuestionNumbers(results, opts.questionCount);
    const lines: string[] = [
      csvRow(['Assessment:', opts.assessmentName || 'OMR results']),
      '',
      csvRow([
        'S.NO',
        'School Code',
        'School Name',
        'Roll Number',
        'Student',
        'Class',
        'Section',
        ...questions.map((number) => `Q${number}`),
      ]),
    ];
    results.forEach((row, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          row.schoolCode || '',
          row.schoolName || '',
          row.rollNumber || '',
          row.studentName || '',
          row.classNumber || '',
          row.section || '',
          ...questions.map((number) => markedOptionsCell(row.answers?.[String(number)])),
        ]),
      );
    });
    return `${lines.join('\n')}\n`;
  }
  const subjects = opts.subjects?.length ? opts.subjects : subjectsFromResults(results);
  const lines: string[] = [
    csvRow(['Assessment:', opts.assessmentName || 'OMR results']),
    '',
    csvRow([
      'S.NO',
      'School Code',
      'School Name',
      'Roll Number',
      'Student',
      'Class',
      'Section',
      ...subjects,
      'Total Marks',
      '%',
      'Rank Section',
      'Rank Class',
      'School Rank',
      'State',
      'State Rank',
      'National Rank',
      'Status',
    ]),
  ];

  results.forEach((row, idx) => {
    lines.push(
      csvRow([
        idx + 1,
        row.schoolCode || '',
        row.schoolName || '',
        row.rollNumber || '',
        row.studentName || '',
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
        // Ranks come from the full population, never from a filtered row index.
        row.state || '',
        row.stateRankReleased === false && row.rankState == null ? 'Not released' : (row.rankState ?? ''),
        row.nationalRankReleased === false && row.rankNational == null ? 'Not released' : (row.rankNational ?? ''),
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
  opts: {
    assessmentName?: string;
    subjects?: string[];
    resultFormat?: 'marks' | 'responses';
    questionCount?: number;
  } = {},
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

export function buildOmrLeaderboardCsv(leaderboard: OmrLeaderboard): string {
  const schoolFallback = leaderboard.schoolName || '';
  const assessmentName = leaderboard.assessment?.name || 'Leaderboard';
  const sections: { board: string; entries: OmrLeaderboardEntry[] }[] = [
    { board: 'Overall', entries: leaderboard.overall?.entries || [] },
    ...(leaderboard.bySubject || []).map((s) => ({
      board: s.subject || 'Subject',
      entries: s.entries || [],
    })),
  ];

  const lines: string[] = [
    csvRow(['Assessment', assessmentName]),
    ...(schoolFallback ? [csvRow(['School', schoolFallback])] : []),
    '',
    csvRow([
      'S.NO',
      'Board',
      'Rank',
      'Student',
      'Roll Number',
      'School',
      'Class',
      'Section',
      'Marks',
      'Percentage',
      'State',
      'State Rank',
      'National Rank',
    ]),
  ];

  let n = 1;
  for (const section of sections) {
    for (const entry of section.entries) {
      lines.push(
        csvRow([
          n++,
          section.board,
          entry.rank ?? '',
          entry.studentName || '',
          entry.rollNumber || '',
          entry.schoolName || schoolFallback,
          entry.classNumber || '',
          entry.section || '',
          excelSafeScoreFraction(entry.marksObtained ?? 0, entry.totalMarks ?? 0),
          entry.percentage ?? '',
          entry.state || '',
          entry.stateRankReleased === false && entry.rankState == null ? 'Not released' : (entry.rankState ?? ''),
          entry.nationalRankReleased === false && entry.rankNational == null ? 'Not released' : (entry.rankNational ?? ''),
        ]),
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

export function omrLeaderboardCsvFilename(leaderboard: OmrLeaderboard): string {
  const base = leaderboard.assessment?.name || 'leaderboard';
  return `${base.replace(/[^a-z0-9-]+/gi, '_')}-leaderboard.csv`;
}

export async function downloadOmrLeaderboardCsv(leaderboard: OmrLeaderboard): Promise<void> {
  const filename = omrLeaderboardCsvFilename(leaderboard);
  const content = buildOmrLeaderboardCsv(leaderboard);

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

  await saveCsvToDevice(filename, content, 'Save OMR leaderboard', 'share');
}
