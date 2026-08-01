/**
 * Force-hide React Native's FPS / Perf Monitor overlay.
 * Dev Menu → "Show Perf Monitor" persists in device prefs; clear it on boot.
 */
import { NativeModules, Platform } from 'react-native';

let ran = false;

export function disablePerfMonitorOverlay() {
  if (!__DEV__ || ran) return;
  ran = true;

  try {
    // Android: setProfilingEnabled maps to setFpsDebugEnabled (FpsView overlay).
    NativeModules.DevSettings?.setProfilingEnabled?.(false);
  } catch {
    // DevSettings missing in release / some Expo Go builds — ignore.
  }

  // iOS Perf Monitor is a separate flag; hide via PerfMonitor native module if present.
  if (Platform.OS === 'ios') {
    try {
      NativeModules.PerfMonitor?.hide?.();
      NativeModules.PerfMonitor?.setEnabled?.(false);
    } catch {
      // optional
    }
  }
}
