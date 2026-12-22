/** S-02: Bunny signed links carry `expires=<unix seconds>`; refresh before casting when one is about to lapse. */
export const LINK_REFRESH_MARGIN_MS = 10 * 60 * 1000;

export function signedLinkExpiresSoon(url: string | null | undefined, now = Date.now(), marginMs = LINK_REFRESH_MARGIN_MS): boolean {
  const match = /[?&]expires=(\d{9,})(?:&|$)/.exec(String(url || ''));
  if (!match) return false; // unsigned link: nothing to refresh
  return Number(match[1]) * 1000 - now <= marginMs;
}
