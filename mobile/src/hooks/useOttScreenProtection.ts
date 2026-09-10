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

async function applyProtection(): Promise<void> {
  const ScreenCapture = getScreenCapture();
  if (!ScreenCapture || !canProtectScreen()) return;
  try {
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
  useEffect(() => {
    if (!enabled || !canProtectScreen()) return;

    activeProtectionConsumers += 1;
    void applyProtection();

    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && activeProtectionConsumers > 0) {
        void applyProtection();
      }
    });

    return () => {
      appStateSubscription.remove();
      activeProtectionConsumers = Math.max(0, activeProtectionConsumers - 1);
      if (activeProtectionConsumers === 0) {
        void removeProtection();
      }
    };
  }, [enabled]);
}
