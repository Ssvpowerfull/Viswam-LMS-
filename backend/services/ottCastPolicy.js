/**
 * Screen protection and casting are independent school permissions.
 * A missing allowCasting value keeps the previous effective rule:
 * casting was available only while screen protection was off.
 */
export function isScreenProtectionEnabled(features = {}) {
  return features?.screenProtection !== false;
}

export function resolveAllowCasting(features = {}) {
  if (features?.allowCasting === true) return true;
  if (features?.allowCasting === false) return false;
  return isScreenProtectionEnabled(features) === false;
}

export function isCastingAllowed(policy = {}) {
  return policy?.allowCastingEnabled === true;
}

export function assertCastingAllowed(restrictions) {
  const allowed =
    restrictions?.allowCastingEnabled === true ||
    (restrictions?.allowCastingEnabled === undefined &&
      resolveAllowCasting(restrictions?.features || {}));
  if (!allowed) {
    const err = new Error('Casting is not enabled for your school.');
    err.code = 'CASTING_DISABLED';
    err.status = 403;
    throw err;
  }
  return true;
}
