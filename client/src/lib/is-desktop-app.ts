/** True when running inside the SkillHour Windows desktop (.exe) with Electron preload. */
export function isDesktopApp(): boolean {
  return Boolean(typeof window !== "undefined" && window.viswamDesktop?.isDesktopApp);
}
