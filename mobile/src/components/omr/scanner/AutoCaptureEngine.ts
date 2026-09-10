import { useRef } from 'react';
import type { OmrLiveDetectionResult } from '@/src/lib/omr-api';

/**
 * AutoCaptureEngine — Adobe-style: lock a paper outline, brief settle, shoot.
 * Live frames are soft/compressed; never wait forever on blurry/unstable.
 */

const STABILITY_TICKS = 2;
const MIN_FILL_FRACTION = 0.18;
const MIN_STABLE_MS = 450;
const MAX_SAMPLE_GAP_MS = 5000;
const MAX_CORNER_DRIFT = 0.035;

/** Only strong light-to-dark differences count. Ambiguous samples and small
 * lighting changes cannot identify a replacement sheet. Not an answer read. */
export function differentSheetMarks(a?: string | null, b?: string | null): boolean {
  if (!a || !b || a.length !== b.length || a.length < 100 || !/^[012]+$/.test(a + b)) return false;
  let differences = 0;
  for (let i = 0; i < a.length; i++) if ((a[i] === '0' && b[i] === '2') || (a[i] === '2' && b[i] === '0')) differences++;
  return differences >= Math.max(24, Math.ceil(a.length * 0.06));
}

export type CaptureReadiness = {
  documentVisible: boolean;
  sharpnessOk: boolean;
  stableOk: boolean;
  exposureOk: boolean;
  allCornersFound: boolean;
  fullyReady: boolean;
};

export function hasValidQuad(tick: OmrLiveDetectionResult): boolean {
  const quad = tick.overlay?.documentQuad;
  // Live detect allows edge-touching pages (sheet filling the preview).
  // Rejecting coords near 0/1 blocked auto-capture while the green overlay still drew.
  return Boolean(
    Array.isArray(quad) &&
      quad.length === 4 &&
      quad.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
      ),
  );
}

/** Reject wildly skewed “diagonal” false quads that are not page-like. */
function quadLooksLikePage(tick: OmrLiveDetectionResult): boolean {
  const quad = tick.overlay?.documentQuad;
  if (!hasValidQuad(tick) || !quad) return false;
  const lengths = [0, 1, 2, 3].map((i) => {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  });
  const [l0, l1, l2, l3] = lengths;
  const ratioW = Math.max(l0, l2) / Math.max(0.001, Math.min(l0, l2));
  const ratioH = Math.max(l1, l3) / Math.max(0.001, Math.min(l1, l3));
  if (ratioW > 1.75 || ratioH > 1.75) return false;
  const xs = quad.map((p) => p[0]);
  const ys = quad.map((p) => p[1]);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);
  if (bw < 0.25 || bh < 0.25) return false;
  const aspect = Math.max(bw, bh) / Math.max(0.001, Math.min(bw, bh));
  return aspect >= 1.0 && aspect <= 2.6;
}

export function isDocumentTooSmall(fillFraction: number | null | undefined): boolean {
  return typeof fillFraction === 'number' && fillFraction > 0 && fillFraction < MIN_FILL_FRACTION;
}

export function evaluateReadiness(tick: OmrLiveDetectionResult): CaptureReadiness {
  const status = tick.status;
  const corners = tick.cornersFound ?? 0;
  const allCornersFound = Boolean(tick.allCornersFound) || corners >= 4;
  const documentVisible = status !== 'no-document' && (corners > 0 || hasValidQuad(tick));
  // Live JPEG previews are often soft — do not block capture on blur/unstable.
  const sharpnessOk = true;
  const stableOk = true;
  const exposureOk = status !== 'dark' && status !== 'glare';
  const tooSmall = isDocumentTooSmall(tick.fillFraction);
  const fillOk =
    typeof tick.fillFraction !== 'number' || tick.fillFraction >= MIN_FILL_FRACTION;
  const fullyReady =
    tick.ok === true &&
    status !== 'error' &&
    status !== 'no-document' &&
    status !== 'partial-corners' &&
    status !== 'low-quality' &&
    hasValidQuad(tick) &&
    quadLooksLikePage(tick) &&
    (corners >= 3 || allCornersFound || status === 'ready') &&
    documentVisible &&
    exposureOk &&
    !tooSmall &&
    fillOk &&
    (tick.confidence ?? 0) >= 0.08;

  return { documentVisible, sharpnessOk, stableOk, exposureOk, allCornersFound, fullyReady };
}

export class AutoCaptureEngine {
  private captured = false;
  private absentAt: number | null = null;
  private absentTicks = 0;
  private capturedMarks: string | null = null;
  private replacementMarks: string | null = null;
  private lastReadyMarks: string | null = null;
  get waitingForRemoval() { return this.captured; }
  isReplacement(tick: OmrLiveDetectionResult) {
    return evaluateReadiness(tick).fullyReady && differentSheetMarks(this.capturedMarks, tick.markSignature);
  }
  markCaptured(marks?: string) { this.capturedMarks = marks || this.lastReadyMarks; this.captured = true; this.absentAt = null; this.absentTicks = 0; this.reset(); }
  private streak = 0;
  private anchor: number[][] | null = null;
  private startedAt = 0;
  private lastAt = 0;

  evaluate(tick: OmrLiveDetectionResult, now = Date.now()): { readiness: CaptureReadiness; shouldFire: boolean } {
    const readiness = evaluateReadiness(tick);
    if (readiness.fullyReady) this.lastReadyMarks = tick.markSignature || null;
    if (this.captured) {
      if (tick.ok === true && tick.status === 'no-document' && (tick.cornersFound ?? 0) === 0) {
        if (this.absentAt === null || now - this.lastAt > MAX_SAMPLE_GAP_MS) {
          this.absentAt = now; this.absentTicks = 0;
        }
        this.absentTicks++;
        if (this.absentTicks >= 2 && now - this.absentAt >= 500) {
          this.captured = false; this.absentAt = null; this.absentTicks = 0;
        }
      } else { this.absentAt = null; this.absentTicks = 0; }
      const replacement = this.isReplacement(tick);
      if (!replacement) {
        this.reset();
        this.lastAt = now;
        return { readiness, shouldFire: false };
      }
      if (differentSheetMarks(this.replacementMarks, tick.markSignature)) this.reset();
      this.replacementMarks = tick.markSignature || null;
    }
    const quad = tick.overlay?.documentQuad;
    if (!readiness.fullyReady || !quad) {
      this.reset();
      return { readiness, shouldFire: false };
    }
    const moved = !this.anchor || quad.some((p, i) =>
      Math.hypot(p[0] - this.anchor![i][0], p[1] - this.anchor![i][1]) > MAX_CORNER_DRIFT);
    if (moved || now - this.lastAt > MAX_SAMPLE_GAP_MS) {
      this.anchor = quad.map(p => [...p]);
      this.startedAt = now;
      this.streak = 0;
    }
    this.lastAt = now;
    this.streak += 1;
    const shouldFire = this.streak >= STABILITY_TICKS && now - this.startedAt >= MIN_STABLE_MS;
    if (shouldFire) { this.captured = false; this.reset(); }
    return { readiness, shouldFire };
  }

  reset() {
    this.replacementMarks = null;
    this.streak = 0;
    this.anchor = null;
    this.startedAt = 0;
    this.lastAt = 0;
  }
}

export function useAutoCaptureEngine(): AutoCaptureEngine {
  const ref = useRef<AutoCaptureEngine | null>(null);
  if (!ref.current) ref.current = new AutoCaptureEngine();
  return ref.current;
}
