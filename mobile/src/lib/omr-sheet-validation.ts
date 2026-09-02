import type { OmrScanResult } from '@/src/lib/omr-api';

/** True when the CV read of the test-name bubble disagrees with the selected exam. */
export function sheetTestNameMismatch(
  scanResult: OmrScanResult,
  expectedTestName: string | null | undefined,
): boolean {
  if (scanResult.testNameMismatch) return true;
  const detected = scanResult.detectedTestName?.trim() || null;
  const expected =
    scanResult.assessmentTestName?.trim() || expectedTestName?.trim() || null;
  if (!detected || !expected) return false;
  if ((scanResult.testNameConfidence ?? 0) < 0.45) return false;
  return detected.toLowerCase() !== expected.toLowerCase();
}

export function formatTestNameMismatchAlert(
  sheets: Array<{ scanResult: OmrScanResult; rollNumber?: string }>,
  expectedTestName: string | null | undefined,
): string {
  const mismatched = sheets.filter((s) =>
    sheetTestNameMismatch(s.scanResult, expectedTestName),
  );
  if (!mismatched.length) return '';
  const lines = mismatched.slice(0, 3).map((s) => {
    const detected =
      s.scanResult.detectedTestName?.trim() ||
      s.scanResult.testName?.trim() ||
      '?';
    const roll = s.rollNumber?.trim();
    return roll
      ? `Roll ${roll}: sheet shows "${detected}"`
      : `Sheet shows "${detected}"`;
  });
  const more =
    mismatched.length > 3 ? `\n…and ${mismatched.length - 3} more.` : '';
  const expected = expectedTestName?.trim() || 'the selected exam';
  return (
    `${mismatched.length} sheet(s) have a different test name bubbled than ${expected}.\n\n` +
    `${lines.join('\n')}${more}\n\nYou can still submit — grading uses ${expected}.`
  );
}
