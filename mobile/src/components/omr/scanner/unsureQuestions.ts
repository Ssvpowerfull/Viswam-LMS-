import type { OmrScanResult, OmrSheetAnswers } from '@/src/lib/omr-api';

const OPTIONS = ['A', 'B', 'C', 'D'] as const;
export type OmrOption = (typeof OPTIONS)[number];
export { OPTIONS as OMR_CHOICE_OPTIONS };

/** Questions the scanner could not trust — teacher should mark these. */
export function getUnsureQuestionNumbers(result: OmrScanResult): number[] {
  const set = new Set<number>();

  for (const q of result.multiMarkedQuestions || []) {
    const n = Number(q);
    if (Number.isFinite(n) && n >= 1) set.add(n);
  }
  for (const q of result.uncertain || []) {
    const n = Number(q);
    if (Number.isFinite(n) && n >= 1) set.add(n);
  }

  const details = result.answerDetails || {};
  for (const [key, detail] of Object.entries(details)) {
    const n = Number(key);
    if (!Number.isFinite(n) || n < 1) continue;
    const status = String(detail?.status || '');
    if (status === 'multi' || status === 'uncertain') set.add(n);
  }

  return [...set].sort((a, b) => a - b);
}

export function applyTeacherMarks(
  result: OmrScanResult,
  marks: Record<number, OmrOption[]>,
): OmrScanResult {
  const answers: OmrSheetAnswers = { ...(result.answers || {}) };
  const multi = new Set(result.multiMarkedQuestions || []);
  const uncertain = new Set(result.uncertain || []);
  const details = { ...(result.answerDetails || {}) };

  for (const [rawQ, opts] of Object.entries(marks)) {
    const q = Number(rawQ);
    if (!Number.isFinite(q)) continue;
    const cleaned = [...new Set(opts.map((o) => String(o).toUpperCase()).filter(Boolean))];
    answers[String(q)] = cleaned;
    multi.delete(q);
    uncertain.delete(q);
    details[String(q)] = {
      status: cleaned.length ? 'answered' : 'blank',
      confidence: 1,
      marked: cleaned,
      bubbles: details[String(q)]?.bubbles || {},
    };
  }

  const answeredCount = Object.values(answers).filter((v) => Array.isArray(v) && v.length > 0).length;
  const remainingMulti = [...multi].sort((a, b) => a - b);
  const remainingUncertain = [...uncertain].sort((a, b) => a - b);

  return {
    ...result,
    answers,
    answerDetails: details,
    multiMarkedQuestions: remainingMulti,
    uncertain: remainingUncertain,
    answeredCount,
    // Every question the scanner couldn't trust now has a teacher-confirmed
    // answer — don't keep reporting the stale pre-review scan confidence as
    // if it still applies.
    manuallyVerified: Object.keys(marks).length > 0 && remainingMulti.length === 0 && remainingUncertain.length === 0,
  };
}

/** Ensure process UI stays up at least this long (feels deliberate, not a flash). */
export const OMR_MIN_PROCESS_MS = 2500;

export function waitAtLeast(startedAt: number, minMs: number = OMR_MIN_PROCESS_MS): Promise<void> {
  const left = minMs - (Date.now() - startedAt);
  if (left <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, left));
}
