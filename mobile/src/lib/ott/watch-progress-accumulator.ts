/** Send a progress heartbeat after this many accumulated seconds of real playback. */
export const REPORT_INTERVAL_SECONDS = 15;
/** Ignore timeupdate jumps bigger than this — a seek/loop, not real playback. */
export const MAX_PLAUSIBLE_DELTA_SECONDS = 2;

export type FlushDecision = {
  shouldFlush: boolean;
  delta: number;
  positionSeconds: number;
  durationSeconds: number;
};

/**
 * Pure, framework-free accumulator for the "should we send a watch-progress
 * heartbeat now" decision. Mirrors client/src/lib/ott/watch-progress-accumulator.ts —
 * kept as a plain class so the throttling/seek-rejection logic can be unit-tested
 * without React Native's runtime.
 */
export class WatchProgressAccumulator {
  private pendingDelta = 0;
  private lastPosition = 0;
  private lastDuration = 0;

  /** Call on every timeupdate. Returns whether accumulated watch time crossed the report threshold. */
  recordTimeUpdate(position: number, duration: number): FlushDecision {
    const delta = position - this.lastPosition;
    if (delta > 0 && delta < MAX_PLAUSIBLE_DELTA_SECONDS) {
      this.pendingDelta += delta;
    }
    this.lastPosition = position;
    this.lastDuration = duration;
    return this.maybeFlush(false);
  }

  /** Call on pause/ended/unmount — always flushes whatever is pending, even if under threshold. */
  forceFlush(position?: number, duration?: number): FlushDecision {
    if (position !== undefined) this.lastPosition = position;
    if (duration !== undefined) this.lastDuration = duration;
    return this.maybeFlush(true);
  }

  private maybeFlush(force: boolean): FlushDecision {
    const delta = this.pendingDelta;
    const shouldFlush = force ? delta > 0 : delta >= REPORT_INTERVAL_SECONDS;
    if (shouldFlush) this.pendingDelta = 0;
    return {
      shouldFlush,
      delta: shouldFlush ? delta : 0,
      positionSeconds: this.lastPosition,
      durationSeconds: this.lastDuration,
    };
  }
}
