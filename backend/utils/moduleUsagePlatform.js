export const MODULE_USAGE_PLATFORMS = ['mobile', 'desktop', 'web', 'unknown'];

export function normalizeUsagePlatform(value) {
  return MODULE_USAGE_PLATFORMS.includes(value) ? value : 'unknown';
}

/** Older records have no platform. Keep their time visible without guessing. */
export function usagePlatformSeconds(row) {
  const mobile = Math.max(0, Number(row.mobileSeconds) || 0);
  const desktop = Math.max(0, Number(row.desktopSeconds) || 0);
  const web = Math.max(0, Number(row.webSeconds) || 0);
  return {
    mobile, desktop, web,
    unknown: Math.max(0, (Number(row.totalActiveSeconds) || 0) - mobile - desktop - web),
  };
}
