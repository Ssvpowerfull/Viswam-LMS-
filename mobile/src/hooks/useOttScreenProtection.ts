import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';
import { isExpoGo } from '@/src/lib/viswam-video-playback';

const OTT_CAPTURE_KEY = 'viswam-ott-playback';
let activeProtectionConsumers = 0;

function canProtectScreen(): boolean {
  if (Platform.OS === 'web') return false;
  // iOS Expo Go can crash when screen capture protection and video are combined.
  // Android Expo Go supports FLAG_SECURE, so protection must not be skipped there.
  return !(Platform.OS === 'ios' && isExpoGo());
}

async function applyProtection(): Promise<void> {
  if (!canProtectScreen()) return;
  try {
    await ScreenCapture.preventScreenCaptureAsync(OTT_CAPTURE_KEY);
    if (Platform.OS === 'ios') {
      await ScreenCapture.enableAppSwitcherProtectionAsync();
    }
  } catch (error) {
    console.warn('[OTT screen protection] Could not block screen capture', error);
  }
}

async function removeProtection(): Promise<void> {
  if (!canProtectScreen()) return;
  try {
    await ScreenCapture.allowScreenCaptureAsync(OTT_CAPTURE_KEY);
    if (Platform.OS === 'ios') {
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
      // Reapply FLAG_SECURE after activity/background transitions.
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
