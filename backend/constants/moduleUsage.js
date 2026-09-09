/**
 * Shared tuning for module-wise active-usage tracking.
 *
 * The client mirrors these values in `client/src/lib/module-registry.ts`; the
 * server is authoritative and re-sends them on every `/api/module-usage/start`.
 */

/** How often an active tab reports in. */
export const MODULE_USAGE_HEARTBEAT_SECONDS = 30;

/**
 * Hard ceiling for a single heartbeat contribution (1.5x the interval).
 * Keeps a tab that reconnects after being offline from crediting the gap.
 */
export const MODULE_USAGE_MAX_CREDIT_SECONDS = 45;

/**
 * Heartbeat lease. An `active` session whose last heartbeat is older than this
 * is stale: it stops owning the module and is expired by the sweeper/lazy check.
 */
export const MODULE_USAGE_LEASE_SECONDS = 90;

/**
 * Centralized idle policy. No pointer/keyboard/touch/scroll/focus activity for
 * this long ends the tracking session with `endReason: 'idle'`; a new session
 * starts when the user comes back and is still inside the same module.
 *
 * 2 minutes — short enough that an abandoned tab stops billing quickly, long
 * enough that reading a page is not cut off. While a video or audio player is
 * actually playing, clients treat that as activity so a hands-off watch is not
 * split into 2-minute idle sessions.
 */
export const MODULE_USAGE_IDLE_THRESHOLD_SECONDS = 120;

/** Reporting timezone when no school/user timezone is available. */
export const DEFAULT_MODULE_USAGE_TIMEZONE = 'Asia/Kolkata';

/** Session lifecycle states. */
export const MODULE_USAGE_STATUSES = ['active', 'ended', 'expired'];

/** Why a session stopped being credited. */
export const MODULE_USAGE_END_REASONS = [
  'navigation',
  'hidden',
  'idle',
  'logout',
  'timeout',
  'refresh',
  'midnight',
  'heartbeat-timeout',
  'superseded',
  'manual',
];

export const MODULE_USAGE_CLIENT_CONFIG = {
  heartbeatSeconds: MODULE_USAGE_HEARTBEAT_SECONDS,
  maxCreditSeconds: MODULE_USAGE_MAX_CREDIT_SECONDS,
  leaseSeconds: MODULE_USAGE_LEASE_SECONDS,
  idleThresholdSeconds: MODULE_USAGE_IDLE_THRESHOLD_SECONDS,
};
