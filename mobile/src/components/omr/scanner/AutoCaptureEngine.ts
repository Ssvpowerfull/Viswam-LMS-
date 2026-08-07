import { useRef } from 'react';
import type { OmrLiveDetectionResult } from '@/src/lib/omr-api';

/**
 * AutoCaptureEngine — decides *when* to fire a capture. Evaluates the 5
 * conditions the spec calls for independently (document visible, sharp,
 * stable, exposure correct, all 4 corners found) instead of trusting one
 * collapsed server status string, then requires that full readiness to
 * hold for a short stability window before firing.
 */

const STABILITY_TICKS = 2;
/** Never auto-fire on a tiny, distant sheet even if every other condition
 * is met — with no digital zoom, the only way up from here is the teacher
 * physically moving closer. */
const MIN_FILL_FRACTION = 0.45;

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
    !tooSmall;

  return { documentVisible, sharpnessOk, stableOk, exposureOk, allCornersFound, fullyReady };
}

export class AutoCaptureEngine {
  private streak = 0;

  /** Feed one live-detection tick; returns the per-condition readiness plus
   * whether this tick should trigger a capture (and resets the streak when
   * it does, so the next capture needs a fresh stability window). */
  evaluate(tick: OmrLiveDetectionResult): { readiness: CaptureReadiness; shouldFire: boolean } {
    const readiness = evaluateReadiness(tick);
    this.streak = readiness.fullyReady ? this.streak + 1 : 0;
    const shouldFire = this.streak >= STABILITY_TICKS;
    if (shouldFire) this.streak = 0;
    return { readiness, shouldFire };
  }

  reset() {
    this.streak = 0;
  }
}

/** One AutoCaptureEngine instance per camera session, stable across
 * re-renders. */
export function useAutoCaptureEngine(): AutoCaptureEngine {
  const ref = useRef<AutoCaptureEngine | null>(null);
  if (!ref.current) ref.current = new AutoCaptureEngine();
  return ref.current;
}
