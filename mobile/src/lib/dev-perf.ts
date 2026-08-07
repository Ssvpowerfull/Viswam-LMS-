/**
 * Best-effort hide of the FPS / Perf Monitor overlay.
 *
 * Do NOT touch NativeModules.RCTPerfMonitor / PerfMonitor — on Expo Go (New
 * Arch) that lookup logs: "TurboModule RCTPerfMonitor getTurboModule returned nil".
 * Hide via Dev Menu → Toggle performance monitor when the overlay is stuck.
 */
import { DevSettings, NativeModules } from 'react-native';

let ran = false;

function tryHideOnce() {
  try {
    NativeModules.DevSettings?.setProfilingEnabled?.(false);
    NativeModules.DevSettings?.setIsPerfMonitorShown?.(false);
    NativeModules.DevSettings?.setFpsDebugEnabled?.(false);
  } catch {
    // optional
  }

  try {
    (DevSettings as { setProfilingEnabled?: (v: boolean) => void }).setProfilingEnabled?.(false);
  } catch {
    // optional
  }
}

/** Call at app entry; retries shortly after paint (overlay can reappear after reload). */
export function disablePerfMonitorOverlay() {
  if (!__DEV__) return;
  tryHideOnce();
  if (ran) return;
  ran = true;
  setTimeout(tryHideOnce, 0);
  setTimeout(tryHideOnce, 500);
  setTimeout(tryHideOnce, 1500);
}
