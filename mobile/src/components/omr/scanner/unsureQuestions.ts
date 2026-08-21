/** Ensure process UI stays up at least this long (feels deliberate, not a flash). */
export const OMR_MIN_PROCESS_MS = 2500;

export function waitAtLeast(startedAt: number, minMs: number = OMR_MIN_PROCESS_MS): Promise<void> {
  const left = minMs - (Date.now() - startedAt);
  if (left <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, left));
}
