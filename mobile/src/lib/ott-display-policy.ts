/**
 * Screen protection and casting are independent.
 * FLAG_SECURE follows screen protection even while authorized media casting is active.
 */
export function shouldProtectOttScreen(screenProtectionEnabled: boolean, _allowCasting = false): boolean {
  return screenProtectionEnabled;
}

/** Cast when the school allows it. Screen protection does not hide authorized casting. */
export function isOttCastingAllowed(allowCasting: boolean, _screenProtectionEnabled = false): boolean {
  return Boolean(allowCasting);
}
