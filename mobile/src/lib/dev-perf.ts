/**
 * Force-hide React Native's FPS / Perf Monitor overlay (RCTPerfMonitor).
 * Dev Menu → "Show Perf Monitor" persists in device prefs; clear it on boot.
 */
import { DevSettings, NativeModules, Platform } from 'react-native';

let ran = false;

function tryHideOnce() {
  try {
    // Shared DevSettings bridge (Android FPS + some iOS builds).
    NativeModules.DevSettings?.setProfilingEnabled?.(false);
    NativeModules.DevSettings?.setIsPerfMonitorShown?.(false);
    NativeModules.DevSettings?.setFpsDebugEnabled?.(false);
  } catch {
    // optional
  }

  try {
    // Public RN DevSettings helper when available.
    (DevSettings as { setProfilingEnabled?: (v: boolean) => void }).setProfilingEnabled?.(false);
  } catch {
    // optional
  }

  if (Platform.OS === 'ios') {
    try {
      NativeModules.PerfMonitor?.hide?.();
      NativeModules.PerfMonitor?.setEnabled?.(false);
      NativeModules.RCTPerfMonitor?.hide?.();
      NativeModules.RCTPerfMonitor?.setEnabled?.(false);
    } catch {
      // optional
    }
  }
}

/** Call at app entry; retries shortly after paint (overlay can reappear after reload). */
export function disablePerfMonitorOverlay() {
  if (!__DEV__) return;
  tryHideOnce();
  if (ran) return;
  ran = true;
  // Expo Go sometimes enables the overlay after the first JS frame.
  setTimeout(tryHideOnce, 0);
  setTimeout(tryHideOnce, 500);
  setTimeout(tryHideOnce, 1500);
}
