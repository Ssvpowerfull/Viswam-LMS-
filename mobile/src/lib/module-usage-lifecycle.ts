import type { ModuleUsageEndReason } from '@/src/lib/module-usage-api';

/**
 * Logout / session-takeover seam. Call BEFORE clearing the auth token so the
 * final `/end` can still send the bearer.
 */
type TeardownFn = (reason: ModuleUsageEndReason) => void | Promise<void>;

let teardown: TeardownFn | null = null;

export function registerModuleUsageTeardown(fn: TeardownFn): () => void {
  teardown = fn;
  return () => {
    if (teardown === fn) teardown = null;
  };
}

export async function stopModuleUsageTracking(
  reason: ModuleUsageEndReason = 'logout',
): Promise<void> {
  try {
    await teardown?.(reason);
  } catch {
    /* logout must never fail because of tracking */
  }
}
