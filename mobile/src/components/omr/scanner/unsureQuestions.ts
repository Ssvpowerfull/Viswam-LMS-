import type { OmrScanResult, OmrSheetAnswers } from '@/src/lib/omr-api';

const OPTIONS = ['A', 'B', 'C', 'D'] as const;
export type OmrOption = (typeof OPTIONS)[number];
export { OPTIONS as OMR_CHOICE_OPTIONS };

/** Keep the review popup short — teachers should only fix a few real misses. */
export const MAX_UNSURE_QUESTIONS = 3;

type BubbleDetail = {
  fillRatio?: number;
  darkness?: number;
  confidence?: number;
  localContrast?: number;
};

/**
 * True only when a bubble looks like a real pen mark that the decoder still
 * failed to accept — not print noise / empty ring / grid drift.
 */
function looksLikeMisreadInk(bubbles: Record<string, BubbleDetail> | undefined): boolean {
  if (!bubbles) return false;
  return Object.values(bubbles).some((b) => {
    const fill = Number(b?.fillRatio) || 0;
    const lc = Number(b?.localContrast) || 0;
    const dark = Number(b?.darkness) || 0;
    const conf = Number(b?.confidence) || 0;
    return fill >= 0.36 && lc >= 0.26 && dark >= 48 && conf >= 0.38;
  });
}

/**
 * Questions that were not detected correctly and need teacher review:
 * - multi-mark (two+ strong fills), or
 * - uncertain with clear pen-like ink that the engine still rejected
 *
 * Blank / empty / noisy rows never open this popup.
 */
export function getUnsureQuestionNumbers(result: OmrScanResult): number[] {
  const details = result.answerDetails || {};
  const uncertain: number[] = [];
  const multi: number[] = [];
  const seen = new Set<number>();

  // Trust each question's own answerDetails.status as the source of truth —
  // never the caller-supplied array a question number came from. A question
  // that's been resolved to 'answered' since the multi/uncertain list was
  // built (e.g. a later refine pass) must never re-open the popup for an
  // answer that's already been correctly detected and selected.
  const consider = (raw: unknown) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 1 || seen.has(n)) return;
    const detail = details[String(n)];
    const status = String(detail?.status || '').toLowerCase();

    if (status === 'multi') {
      seen.add(n);
      multi.push(n);
      return;
    }
    if (status === 'uncertain' && looksLikeMisreadInk(detail?.bubbles)) {
      seen.add(n);
      uncertain.push(n);
    }
  };

  for (const q of result.multiMarkedQuestions || []) consider(q);
  for (const q of result.uncertain || []) consider(q);

  for (const [key, detail] of Object.entries(details)) {
    const status = String(detail?.status || '').toLowerCase();
    if (status === 'multi' || status === 'uncertain') consider(key);
  }

  uncertain.sort((a, b) => a - b);
  multi.sort((a, b) => a - b);
  return [...uncertain, ...multi].slice(0, MAX_UNSURE_QUESTIONS);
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
    manuallyVerified:
      Object.keys(marks).length > 0 && remainingMulti.length === 0 && remainingUncertain.length === 0,
  };
}

/** Ensure process UI stays up at least this long (feels deliberate, not a flash). */
export const OMR_MIN_PROCESS_MS = 2500;

export function waitAtLeast(startedAt: number, minMs: number = OMR_MIN_PROCESS_MS): Promise<void> {
  const left = minMs - (Date.now() - startedAt);
  if (left <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, left));
}
