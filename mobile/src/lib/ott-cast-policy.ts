export function resolveAllowCasting(
  allowCastingEnabled: boolean | undefined,
  screenProtectionEnabled: boolean,
): boolean {
  if (allowCastingEnabled === true) return true;
  if (allowCastingEnabled === false) return false;
  return screenProtectionEnabled === false;
}
