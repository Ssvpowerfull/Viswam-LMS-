import type { ModuleUsageEndReason } from "@/lib/module-usage-api";

/**
 * Single teardown seam for module usage tracking.
 *
 * Logout implementations call `stopModuleUsageTracking()` instead of each one
 * re-implementing tracker cleanup. The tracker registers itself while mounted;
 * when nothing is registered this is a no-op, so callers never need a guard.
 *
 * Call this BEFORE clearing the auth token — the tracker needs the bearer to
 * post its final `end`.
 */
type TeardownFn = (reason: ModuleUsageEndReason) => void;

let teardown: TeardownFn | null = null;

export function registerModuleUsageTeardown(fn: TeardownFn): () => void {
  teardown = fn;
  return () => {
    if (teardown === fn) teardown = null;
  };
}

export function stopModuleUsageTracking(reason: ModuleUsageEndReason = "logout"): void {
  try {
    teardown?.(reason);
  } catch {
    /* logout must never fail because of tracking */
  }
}
