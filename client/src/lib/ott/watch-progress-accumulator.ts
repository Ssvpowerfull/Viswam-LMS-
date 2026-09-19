/** Send a progress heartbeat after this many accumulated seconds of real playback. */
export const REPORT_INTERVAL_SECONDS = 15;
/** Allow normal event jitter; larger advances must fit the elapsed playback time. */
export const MAX_PLAUSIBLE_DELTA_SECONDS = 2;

export type FlushDecision = {
  shouldFlush: boolean;
  delta: number;
  positionSeconds: number;
  durationSeconds: number;
};

/**
 * Pure, framework-free accumulator for the "should we send a watch-progress
 * heartbeat now" decision. Kept separate from the React hook so the throttling
 * and seek-rejection logic can be unit-tested without a DOM/React renderer.
 */
export class WatchProgressAccumulator {
  private pendingDelta = 0;
  private lastPosition = 0;
  private lastDuration = 0;
  private lastSampleAt: number;

  constructor(private readonly now: () => number = () => performance.now()) {
    this.lastSampleAt = now();
  }

  /** Call on every timeupdate. Returns whether accumulated watch time crossed the report threshold. */
  recordTimeUpdate(position: number, duration: number): FlushDecision {
    this.accumulate(position, duration);
    return this.maybeFlush(false);
  }

  private accumulate(position: number, duration: number) {
    if (!Number.isFinite(position) || position < 0) return;
    const sampleAt = this.now();
    const elapsed = Math.max(0, (sampleAt - this.lastSampleAt) / 1000);
    const delta = position - this.lastPosition;
    // Native/WebView callbacks can be throttled. Accept delayed playback at up
    // to 2x speed, but reject seeks that advance faster than elapsed time allows.
    const plausibleDelta = Math.max(MAX_PLAUSIBLE_DELTA_SECONDS, elapsed * 2 + 0.5);
    if (delta > 0 && delta <= plausibleDelta) {
      this.pendingDelta += delta;
    }
    this.lastSampleAt = sampleAt;
    this.lastPosition = position;
    // HLS often reports duration as Infinity — ignore non-finite values so we
    // keep a previously known finite duration for progress %.
    if (Number.isFinite(duration) && duration > 0) this.lastDuration = duration;
  }

  /** Call on pause/ended/unmount — always flushes whatever is pending, even if under threshold. */
  forceFlush(position?: number, duration?: number): FlushDecision {
    if (position !== undefined) this.accumulate(position, duration ?? this.lastDuration);
    this.lastSampleAt = this.now();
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
