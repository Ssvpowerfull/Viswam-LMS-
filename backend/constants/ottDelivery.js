/** Per-school OTT delivery modes (Super Admin → School Access). */
export const OTT_DELIVERY_MODES = ['download', 'stream', 'hybrid'];

export const DEFAULT_OTT_DELIVERY_MODE = 'download';

/** Default streaming view cap per video per user (Super Admin can override). */
export const DEFAULT_MAX_VIDEO_VIEWS = 2;

/** Allowed view limits; null = unlimited. */
export const OTT_VIEW_LIMIT_OPTIONS = [1, 2, 3, 4, 5, null];

export function normalizeOttDeliveryMode(value) {
  const m = String(value || '').toLowerCase().trim();
  return OTT_DELIVERY_MODES.includes(m) ? m : DEFAULT_OTT_DELIVERY_MODE;
}

export function normalizeMaxVideoViews(value) {
  if (value === null || value === undefined || value === 'unlimited' || value === '') {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_MAX_VIDEO_VIEWS;
  if (n > 5) return null;
  return Math.floor(n);
}

export function ottModeAllowsDownload(mode) {
  const m = normalizeOttDeliveryMode(mode);
  return m === 'download' || m === 'hybrid';
}

export function ottModeAllowsStream(mode) {
  const m = normalizeOttDeliveryMode(mode);
  return m === 'stream' || m === 'hybrid';
}
