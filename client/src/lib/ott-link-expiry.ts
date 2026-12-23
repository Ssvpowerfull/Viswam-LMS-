const MARGIN_MS = 10 * 60 * 1000;

export function refreshDelayMs(url: string | null | undefined, now = Date.now()): number | null {
  const match = /[?&]expires=(\d{9,})(?:&|$)/.exec(String(url || ""));
  if (!match) return null;
  const expiresAt = Number(match[1]) * 1000;
  const lifetime = Math.max(0, expiresAt - now);
  const margin = Math.min(MARGIN_MS, Math.max(30_000, Math.floor(lifetime * 0.1) || MARGIN_MS));
  return Math.max(5_000, expiresAt - now - margin);
}
