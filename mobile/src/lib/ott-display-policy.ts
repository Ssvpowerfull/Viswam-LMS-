import { Platform } from 'react-native';

/**
 * Screen protection and Cast are mutually exclusive.
 * - Protection ON  → block screenshots/recording (FLAG_SECURE); hide Cast.
 * - Protection OFF → allow screenshots; Cast / Smart View can work.
 * `allowCasting` must not override the school’s protection setting.
 */
export function shouldProtectOttScreen(screenProtectionEnabled: boolean, _allowCasting = false): boolean {
  return screenProtectionEnabled;
}

/**
 * Cast UI only when the player supports it and screen protection is off — and never on a TV itself
 * (Android TV / Fire TV build): a TV has nothing to cast to, and Fire TV has no Google Cast (FT-01).
 */
export function isOttCastingAllowed(allowCasting: boolean, screenProtectionEnabled: boolean): boolean {
  return Boolean(allowCasting) && !screenProtectionEnabled && !Platform.isTV;
}
