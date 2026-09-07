import { useRef } from 'react';
import type { OmrLiveDetectionResult } from '@/src/lib/omr-api';

/**
 * AutoCaptureEngine — decides *when* to fire a capture. Evaluates the 5
 * conditions the spec calls for independently (document visible, sharp,
 * stable, exposure correct, all 4 corners found) instead of trusting one
 * collapsed server status string, then requires that full readiness to
 * hold for a short stability window before firing.
 */

const STABILITY_TICKS = 3;
/** Never auto-fire on a tiny, distant sheet even if every other condition
 * is met — with no digital zoom, the only way up from here is the teacher
 * physically moving closer. */
const MIN_FILL_FRACTION = 0.50;
const MIN_STABLE_MS = 1200;
const MAX_SAMPLE_GAP_MS = 5000;
const MAX_CORNER_DRIFT = 0.018;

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

export function isDocumentTooSmall(fillFraction: number | null | undefined): boolean {
  return typeof fillFraction === 'number' && fillFraction > 0 && fillFraction < MIN_FILL_FRACTION;
}

export function evaluateReadiness(tick: OmrLiveDetectionResult): CaptureReadiness {
  const status = tick.status;
  const documentVisible = status !== 'no-document' && (tick.cornersFound ?? 0) > 0;
  const allCornersFound = Boolean(tick.allCornersFound);
  const sharpnessOk = status !== 'blurry';
  const stableOk = status !== 'unstable';
  const exposureOk = status !== 'dark' && status !== 'glare';
  const tooSmall = isDocumentTooSmall(tick.fillFraction);

  const fullyReady =
    tick.ok === true &&
    status === 'ready' &&
    allCornersFound &&
    documentVisible &&
    sharpnessOk &&
    stableOk &&
    exposureOk &&
    !tooSmall &&
    typeof tick.fillFraction === 'number' && tick.fillFraction >= MIN_FILL_FRACTION &&
    (tick.confidence ?? 0) >= 0.35 &&
    tick.sheetRecognized === true &&
    Boolean(tick.overlay?.documentQuad?.length === 4 &&
      tick.overlay.documentQuad.every(p => p.length === 2 && p.every(n => Number.isFinite(n) && n > 0.015 && n < 0.985)));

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

  /** Feed one live-detection tick; returns the per-condition readiness plus
   * whether this tick should trigger a capture (and resets the streak when
   * it does, so the next capture needs a fresh stability window). */
  evaluate(tick: OmrLiveDetectionResult, now = Date.now()): { readiness: CaptureReadiness; shouldFire: boolean } {
    const readiness = evaluateReadiness(tick);
    if (readiness.fullyReady) this.lastReadyMarks = tick.markSignature || null;
    if (this.captured) {
      // Confirmed empty frames or stable changed marks rearm capture. Blur,
      // a network error or moving the same page cannot release the latch.
      if (tick.ok === true && tick.status === 'no-document' && (tick.cornersFound ?? 0) === 0) {
        if (this.absentAt === null || now - this.lastAt > MAX_SAMPLE_GAP_MS) {
          this.absentAt = now; this.absentTicks = 0;
        }
        this.absentTicks++;
        if (this.absentTicks >= 2 && now - this.absentAt >= 600) {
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
      // The replacement still has to pass the same geometry/stability window.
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

/** One AutoCaptureEngine instance per camera session, stable across
 * re-renders. */
export function useAutoCaptureEngine(): AutoCaptureEngine {
  const ref = useRef<AutoCaptureEngine | null>(null);
  if (!ref.current) ref.current = new AutoCaptureEngine();
  return ref.current;
}
