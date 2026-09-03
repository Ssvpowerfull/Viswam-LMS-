import { teacherProcessOmrSheet } from '@/src/lib/omr-api';
import type { OmrScanResult } from '@/src/lib/omr-api';

export type { OmrScanResult };

/**
 * OmrProcessor (client) — the single integration point for perspective
 * correction, enhancement, template alignment, roll-number detection, and
 * bubble detection. Those stages run server-side (backend/omr/scanner.py
 * scan()) in one request/response. Used identically for a camera capture and
 * a gallery upload; `manualQuad` is only set when the teacher corrected the
 * corners by hand.
 *
 * ARCHITECTURE NOTE (do not assume this has changed without checking
 * scan()): OMR bubble detection currently occurs during this same request as
 * perspective correction — scan() writes the corrected image to disk right
 * after the initial 4-corner warp (scanner.py ~line 229), but the check that
 * warp is actually trustworthy (ring-anchor content-plausibility, ~line
 * 296-373) already depends on bubble-grid template knowledge and runs before
 * roll/bubble decoding continues in the same call. There is no clean
 * geometry-only seam to split on without threading warped/gray/align_field
 * state between two calls and adding worker-protocol + route + mobile
 * plumbing for a real two-request flow — a real refactor, deferred
 * intentionally, not an oversight. The UI compensates by delaying
 * commit/display of the already-decoded result until the teacher confirms
 * the corrected preview (see CorrectedSheetPreview.tsx / useSheetProcessing
 * .runCapture+confirmCorrection) — no answers are acted on before that.
 */
export function processDocument(opts: {
  uri: string;
  assessmentId?: string;
  section?: string;
  manualQuad?: number[][];
}): Promise<OmrScanResult> {
  return teacherProcessOmrSheet(opts);
}
