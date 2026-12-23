/** Screen protection blocks local screenshots. Casting is a separate school permission. */
export function shouldProtectOttScreen(screenProtectionEnabled: boolean): boolean {
  return screenProtectionEnabled;
}

export function resolveAllowCasting(
  allowCastingEnabled: boolean | undefined,
  screenProtectionEnabled: boolean,
): boolean {
  if (allowCastingEnabled === true) return true;
  if (allowCastingEnabled === false) return false;
  return screenProtectionEnabled === false;
}

export function isOttCastingAllowed(
  allowCasting: boolean,
  _screenProtectionEnabled = false,
): boolean {
  return Boolean(allowCasting);
}
