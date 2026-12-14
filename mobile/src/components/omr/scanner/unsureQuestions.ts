import type { OmrScanResult, OmrSheetAnswers } from '@/src/lib/omr-api';

/** Avoid a distracting one-frame flash without delaying a completed scan. */
export const OMR_MIN_PROCESS_MS = 250;

export function waitAtLeast(startedAt: number, minMs: number = OMR_MIN_PROCESS_MS): Promise<void> {
  const left = minMs - (Date.now() - startedAt);
  if (left <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, left));
}

export type PendingDecision = { question: number; suggested: string | null };

/** Questions the scanner sent to the teacher (tick, cross, dot, circled bubble, shifted
 * grid…) that still have no answer chosen. Picking any option resolves one. */
export function pendingDecisions(
  result: Pick<OmrScanResult, 'uncertain' | 'answerDetails'>,
  answers: OmrSheetAnswers,
): PendingDecision[] {
  return (result.uncertain || [])
    .filter((q) => !(answers[String(q)] || []).length)
    .map((q) => ({ question: q, suggested: result.answerDetails?.[String(q)]?.candidate || null }));
}

export function pendingDecisionText(pending: PendingDecision[]): string {
  const list = pending
    .slice(0, 6)
    .map((p) => (p.suggested ? `Q${p.question} (looks like ${p.suggested})` : `Q${p.question}`))
    .join(', ');
  const more = pending.length > 6 ? ` and ${pending.length - 6} more` : '';
  return `${pending.length} question${pending.length === 1 ? '' : 's'} need your decision: ${list}${more}. Open Mark answers to choose.`;
}
