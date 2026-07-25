import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { apiFetch } from '@/src/lib/api';
import { isExpoGo } from '@/src/lib/viswam-video-playback';

const TOKEN_CACHE_KEY = 'expoPushToken';

const PROJECT_ID =
  Constants.easConfig?.projectId ||
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ||
  '';

let Notifications: typeof import('expo-notifications') | null = null;

/**
 * Remote push was removed from Expo Go in SDK 53+.
 * Only load expo-notifications in a real/dev build.
 */
function pushSupportedOnThisRuntime(): boolean {
  if (Platform.OS === 'web') return false;
  if (isExpoGo()) return false;
  return true;
}

async function loadNotifications() {
  if (Notifications) return Notifications;
  if (!pushSupportedOnThisRuntime()) return null;
  try {
    Notifications = await import('expo-notifications');
    return Notifications;
  } catch (err) {
    console.warn('[push] expo-notifications unavailable:', err);
    return null;
  }
}

export async function ensureAndroidVideoChannel() {
  const mod = await loadNotifications();
  if (!mod || Platform.OS !== 'android') return;
  await mod.setNotificationChannelAsync('videos', {
    name: 'New videos',
    importance: mod.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0B1F3A',
  });
}

/** Ask permission + return Expo push token (null if denied / Expo Go / web). */
export async function getExpoPushTokenSafe(): Promise<string | null> {
  if (!pushSupportedOnThisRuntime()) return null;

  const mod = await loadNotifications();
  if (!mod) return null;

  if (Platform.OS === 'android') {
    await ensureAndroidVideoChannel();
  }

  const current = await mod.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted') {
    const asked = await mod.requestPermissionsAsync();
    status = asked.status;
  }
  if (status !== 'granted') return null;

  if (!PROJECT_ID) {
    console.warn('[push] Missing EAS projectId — cannot get Expo push token');
    return null;
  }

  try {
    const tokenRes = await mod.getExpoPushTokenAsync({ projectId: PROJECT_ID });
    const token = String(tokenRes?.data || '').trim();
    if (!token.startsWith('ExponentPushToken[')) return null;
    await AsyncStorage.setItem(TOKEN_CACHE_KEY, token).catch(() => {});
    return token;
  } catch (err) {
    console.warn('[push] getExpoPushTokenAsync failed:', err);
    return null;
  }
}

export async function registerPushTokenWithBackend(): Promise<boolean> {
  if (!pushSupportedOnThisRuntime()) return false;
  const token = await getExpoPushTokenSafe();
  if (!token) return false;
  const appVersion = Constants.expoConfig?.version || Constants.nativeAppVersion || '';
  const res = await apiFetch('/api/push/register', {
    method: 'POST',
    body: JSON.stringify({
      expoPushToken: token,
      platform: Platform.OS,
      appVersion,
    }),
  });
  return res.ok;
}

export async function unregisterPushTokenFromBackend(): Promise<void> {
  if (!pushSupportedOnThisRuntime()) return;
  try {
    const cached = await AsyncStorage.getItem(TOKEN_CACHE_KEY).catch(() => null);
    await apiFetch('/api/push/unregister', {
      method: 'DELETE',
      body: JSON.stringify(cached ? { expoPushToken: cached } : {}),
    });
    await AsyncStorage.removeItem(TOKEN_CACHE_KEY).catch(() => {});
  } catch {
    /* best-effort on logout */
  }
}

/** Configure how notifications appear when the app is foregrounded. */
export async function configureForegroundNotificationHandler() {
  if (!pushSupportedOnThisRuntime()) return;
  const mod = await loadNotifications();
  if (!mod) return;
  mod.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}
