import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';

const OTT_CAPTURE_KEY = 'viswam-ott-playback';
let activeProtectionConsumers = 0;

type ScreenCaptureModule = typeof import('expo-screen-capture');

let screenCaptureModule: ScreenCaptureModule | null | undefined;

/** Lazy-load so a missing native module never crashes app boot / OTT screens. */
function getScreenCapture(): ScreenCaptureModule | null {
  if (screenCaptureModule !== undefined) return screenCaptureModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    screenCaptureModule = require('expo-screen-capture') as ScreenCaptureModule;
  } catch {
    screenCaptureModule = null;
  }
  return screenCaptureModule;
}

function canProtectScreen(): boolean {
  if (Platform.OS === 'web') return false;
  // iOS Expo Go can crash when screen capture protection and video are combined.
  if (Platform.OS === 'ios' && Constants.appOwnership === 'expo') return false;
  return getScreenCapture() != null;
}

/**
 * Force FLAG_SECURE / iOS secure layer. Always clear the sticky key first —
 * expo-screen-capture skips native re-apply if the key is already tracked,
 * which left Modal playback unprotected after the first failed attempt.
 */
async function applyProtection(): Promise<void> {
  const ScreenCapture = getScreenCapture();
  if (!ScreenCapture || !canProtectScreen()) return;
  try {
    await ScreenCapture.allowScreenCaptureAsync(OTT_CAPTURE_KEY).catch(() => undefined);
    await ScreenCapture.preventScreenCaptureAsync(OTT_CAPTURE_KEY);
    if (Platform.OS === 'ios' && typeof ScreenCapture.enableAppSwitcherProtectionAsync === 'function') {
      await ScreenCapture.enableAppSwitcherProtectionAsync();
    }
  } catch (error) {
    console.warn('[OTT screen protection] Could not block screen capture', error);
  }
}

async function removeProtection(): Promise<void> {
  const ScreenCapture = getScreenCapture();
  if (!ScreenCapture || Platform.OS === 'web') return;
  try {
    await ScreenCapture.allowScreenCaptureAsync(OTT_CAPTURE_KEY);
    if (Platform.OS === 'ios' && typeof ScreenCapture.disableAppSwitcherProtectionAsync === 'function') {
      await ScreenCapture.disableAppSwitcherProtectionAsync();
    }
  } catch (error) {
    console.warn('[OTT screen protection] Could not restore screen capture', error);
  }
}

/** Block screenshots and recordings while protected OTT playback is mounted. */
export function useOttScreenProtection(enabled: boolean) {
  // When protection is turned off (admin toggle or player unmount), clear FLAG_SECURE
  // even if expo-screen-capture left the window in a sticky protected state.
  useEffect(() => {
    if (enabled || !canProtectScreen()) return;
    if (activeProtectionConsumers === 0) {
      void removeProtection();
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !canProtectScreen()) return;

    activeProtectionConsumers += 1;
    void applyProtection();
    // Modal windows often mount one frame later — re-apply so FLAG_SECURE hits the dialog.
    const retryA = setTimeout(() => {
      if (activeProtectionConsumers > 0) void applyProtection();
    }, 350);
    const retryB = setTimeout(() => {
      if (activeProtectionConsumers > 0) void applyProtection();
    }, 1200);
    const retryC = setTimeout(() => {
      if (activeProtectionConsumers > 0) void applyProtection();
    }, 2500);

    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && activeProtectionConsumers > 0) {
        void applyProtection();
      }
    });

    return () => {
      clearTimeout(retryA);
      clearTimeout(retryB);
      clearTimeout(retryC);
      appStateSubscription.remove();
      activeProtectionConsumers = Math.max(0, activeProtectionConsumers - 1);
      if (activeProtectionConsumers === 0) {
        void removeProtection();
      }
    };
  }, [enabled]);
}
