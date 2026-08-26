import { OMR_TEST_NAME_LABELS, type OmrAssessment, type OmrTestReportGroup } from '@/src/lib/omr-api';

const OTHER_TEST = 'Other';

export type OmrBrowseLevel =
  | { level: 'tests' }
  | { level: 'classes'; testName: string }
  | { level: 'items'; testName: string; classNumber: string };

export type OmrTestFolder = {
  testName: string;
  classCount: number;
  itemCount: number;
};

export type OmrClassFolder = {
  classNumber: string;
  itemCount: number;
};

function classSortKey(cn: string): number {
  const n = parseInt(String(cn || '').replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 999;
}

function testSortKey(name: string): number {
  const idx = (OMR_TEST_NAME_LABELS as readonly string[]).findIndex(
    (t) => t.toUpperCase() === name.toUpperCase(),
  );
  return idx >= 0 ? idx : 1000 + name.localeCompare('zzz');
}

/** Resolve test-name folder key from assessment fields / title. */
export function resolveOmrTestName(row: Pick<OmrAssessment, 'testName' | 'name'>): string {
  const explicit = String(row.testName || '').trim();
  if (explicit) return explicit;
  const title = String(row.name || '');
  for (const label of OMR_TEST_NAME_LABELS) {
    if (new RegExp(`(?:^|[\\s_\\-])${label.replace('-', '\\-')}(?:$|[\\s_\\-])`, 'i').test(title)) {
      return label;
    }
  }
  return OTHER_TEST;
}

export function resolveOmrClassNumber(row: Pick<OmrAssessment, 'classNumber' | 'name'>): string {
  const explicit = String(row.classNumber || '').trim();
  if (explicit) return explicit;
  const m = String(row.name || '').match(/\b(\d{1,2})(?:th|st|nd|rd)?\b/i);
  return m ? m[1] : '—';
}

export function classFolderLabel(classNumber: string): string {
  const cn = String(classNumber || '').trim();
  if (!cn || cn === '—') return 'Class —';
  if (/^class\b/i.test(cn)) return cn;
  return `Class ${cn}`;
}

export function listOmrTestFoldersFromAssessments(rows: OmrAssessment[]): OmrTestFolder[] {
  const map = new Map<string, { classes: Set<string>; count: number }>();
  for (const row of rows) {
    const testName = resolveOmrTestName(row);
    const classNumber = resolveOmrClassNumber(row);
    const entry = map.get(testName) || { classes: new Set<string>(), count: 0 };
    entry.classes.add(classNumber);
    entry.count += 1;
    map.set(testName, entry);
  }
  return [...map.entries()]
    .map(([testName, v]) => ({
      testName,
      classCount: v.classes.size,
      itemCount: v.count,
    }))
    .sort((a, b) => testSortKey(a.testName) - testSortKey(b.testName) || a.testName.localeCompare(b.testName));
}

export function listOmrClassFoldersForTest(
  rows: OmrAssessment[],
  testName: string,
): OmrClassFolder[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (resolveOmrTestName(row) !== testName) continue;
    const classNumber = resolveOmrClassNumber(row);
    map.set(classNumber, (map.get(classNumber) || 0) + 1);
  }
  return [...map.entries()]
    .map(([classNumber, itemCount]) => ({ classNumber, itemCount }))
    .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
}

export function assessmentsInTestClass(
  rows: OmrAssessment[],
  testName: string,
  classNumber: string,
): OmrAssessment[] {
  return rows
    .filter(
      (row) =>
        resolveOmrTestName(row) === testName && resolveOmrClassNumber(row) === classNumber,
    )
    .sort((a, b) =>
      String(a.productCode || '').localeCompare(String(b.productCode || '')) ||
      String(a.subject || '').localeCompare(String(b.subject || '')) ||
      String(a.name || '').localeCompare(String(b.name || '')),
    );
}

export function listOmrTestFoldersFromReportGroups(rows: OmrTestReportGroup[]): OmrTestFolder[] {
  const map = new Map<string, { classes: Set<string>; count: number }>();
  for (const row of rows) {
    const testName = String(row.testName || '').trim() || OTHER_TEST;
    const classNumber = String(row.classNumber || '').trim() || '—';
    const entry = map.get(testName) || { classes: new Set<string>(), count: 0 };
    entry.classes.add(classNumber);
    entry.count += 1;
    map.set(testName, entry);
  }
  return [...map.entries()]
    .map(([testName, v]) => ({
      testName,
      classCount: v.classes.size,
      itemCount: v.count,
    }))
    .sort((a, b) => testSortKey(a.testName) - testSortKey(b.testName) || a.testName.localeCompare(b.testName));
}

export function listOmrClassFoldersForReportTest(
  rows: OmrTestReportGroup[],
  testName: string,
): OmrClassFolder[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const tn = String(row.testName || '').trim() || OTHER_TEST;
    if (tn !== testName) continue;
    const classNumber = String(row.classNumber || '').trim() || '—';
    map.set(classNumber, (map.get(classNumber) || 0) + 1);
  }
  return [...map.entries()]
    .map(([classNumber, itemCount]) => ({ classNumber, itemCount }))
    .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
}

export function reportGroupsInTestClass(
  rows: OmrTestReportGroup[],
  testName: string,
  classNumber: string,
): OmrTestReportGroup[] {
  return rows
    .filter((row) => {
      const tn = String(row.testName || '').trim() || OTHER_TEST;
      const cn = String(row.classNumber || '').trim() || '—';
      return tn === testName && cn === classNumber;
    })
    .sort((a, b) => String(a.program || '').localeCompare(String(b.program || '')));
}
