import { Linking, PermissionsAndroid, Platform } from 'react-native';

/**
 * Android Cast discovery needs runtime Wi‑Fi permissions:
 * - API 33+: NEARBY_WIFI_DEVICES
 * - API 32 and below: ACCESS_FINE_LOCATION (Wi‑Fi scan)
 * Without these, the Cast picker opens empty / “no devices”.
 */
let permissionRequest: Promise<boolean> | null = null;

/** Multiple player controls can mount together; show only one permission request. */
export function ensureOttCastPermissions(): Promise<boolean> {
  if (!permissionRequest) {
    permissionRequest = requestOttCastPermissions().finally(() => {
      permissionRequest = null;
    });
  }
  return permissionRequest;
}

async function requestOttCastPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  try {
    const api = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);

    if (api >= 33) {
      const nearby = 'android.permission.NEARBY_WIFI_DEVICES';
      const already = await PermissionsAndroid.check(nearby as never);
      if (already) return true;
      const result = await PermissionsAndroid.request(nearby as never, {
        title: 'Find nearby TVs',
        message: 'Allow nearby devices so SkillHour can list Chromecast and Cast TVs on your Wi‑Fi.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not now',
      });
      return result === PermissionsAndroid.RESULTS.GRANTED;
    }

    const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    if (await PermissionsAndroid.check(fine)) return true;
    const result = await PermissionsAndroid.request(fine, {
      title: 'Find nearby TVs',
      message: 'Allow location (used only for Wi‑Fi discovery) so SkillHour can find Cast TVs on your network.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

/** Opens Android’s system Cast / Smart View screen (Miracast and many school TVs). */
export async function openSystemCastSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    if (typeof Linking.sendIntent === 'function') {
      await Linking.sendIntent('android.settings.CAST_SETTINGS');
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}
