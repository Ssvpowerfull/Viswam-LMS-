/** True when running inside the VISWAM Windows desktop (.exe) shell or a desktop web bundle. */
export function isDesktopApp(): boolean {
  if (import.meta.env.VITE_DESKTOP_BUILD === "true") return true;
  return Boolean(typeof window !== "undefined" && window.viswamDesktop?.isDesktopApp);
}
