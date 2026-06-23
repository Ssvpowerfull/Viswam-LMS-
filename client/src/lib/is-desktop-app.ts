/** True when running inside the VISWAM Windows desktop (.exe) shell. */
export function isDesktopApp(): boolean {
  return Boolean(typeof window !== 'undefined' && window.viswamDesktop?.isDesktopApp);
}
