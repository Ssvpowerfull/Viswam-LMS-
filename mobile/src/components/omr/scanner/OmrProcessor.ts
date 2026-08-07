import { teacherProcessOmrSheet } from '@/src/lib/omr-api';
import type { OmrScanResult } from '@/src/lib/omr-api';

export type { OmrScanResult };

/**
 * OmrProcessor (client) — the single integration point for perspective
 * correction, enhancement, template alignment, roll-number detection, and
 * bubble detection. Those stages run server-side (backend/omr/
 * perspective_correction.py, image_enhancer.py, template_alignment.py,
 * roll_number_detector.py, bubble_detector.py) in one request/response —
 * splitting them into separate client calls would just add network round
 * trips without moving any real work to the client. Used identically for a
 * camera capture and a gallery upload; `manualQuad` is only set when the
 * teacher corrected the corners by hand.
 */
export function processDocument(opts: {
  uri: string;
  assessmentId?: string;
  manualQuad?: number[][];
}): Promise<OmrScanResult> {
  return teacherProcessOmrSheet(opts);
}
