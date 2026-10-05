import type { OmrScanResult, RollNumberDigit } from '@/src/lib/omr-api';

/** Place a teacher-typed roll into the digit strip, left-aligned, all confident. */
export function overlayEditedRoll(roll: string, existing?: RollNumberDigit[]): RollNumberDigit[] {
  const chars = String(roll || '').replace(/\D/g, '').split('');
  const count = existing?.length || Math.max(10, chars.length || 10);
  return Array.from({ length: count }, (_, i) => ({
    position: i + 1,
    digit: chars[i] ?? null,
    confidence: chars[i] ? 1 : 0,
    status: chars[i] ? 'confident' : 'unmarked',
  }));
}

/** Apply a manual roll correction onto a scan result so the list UI matches. */
export function withEditedRoll<T extends Pick<
  OmrScanResult,
  | 'rollNumber'
  | 'rollNumberComplete'
  | 'rollNumberDigits'
  | 'alreadyScanned'
  | 'studentFound'
  | 'studentName'
  | 'rollNeedsReview'
>>(scan: T, roll: string): T {
  const trimmed = String(roll || '').trim();
  return {
    ...scan,
    rollNumber: trimmed,
    rollNumberComplete: Boolean(trimmed),
    rollNumberDigits: overlayEditedRoll(trimmed, scan.rollNumberDigits),
    alreadyScanned: false,
    studentFound: null,
    studentName: trimmed === scan.rollNumber ? scan.studentName : null,
    rollNeedsReview: !trimmed,
  };
}
