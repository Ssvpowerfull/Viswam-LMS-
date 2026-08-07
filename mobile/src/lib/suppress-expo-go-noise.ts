import { LogBox, Platform } from 'react-native';

const KEEP_AWAKE_RE = /Unable to activate keep awake/i;
const EXPO_AV_DEPRECATION = /\[expo-av\]: Expo AV has been deprecated/i;
const ALLOWS_FULLSCREEN_DEPRECATION = /allowsFullscreen.*deprecated/i;
const EXPO_GO_PUSH_REMOVED =
  /Android Push notifications \(remote notifications\).*removed from Expo Go/i;
/** Android ExoPlayer teardown during Metro reload / host destroy (expo-video). */
const EXOPLAYER_WRONG_THREAD =
  /Player is accessed on the wrong thread|player-accessed-on-wrong-thread/i;
/** Expo Go Fast Refresh: splash VC not registered — harmless. */
const SPLASH_VC_MISSING =
  /No native splash screen registered for given view controller/i;
/** Legacy oversized SecureStore writes — user profile now uses AsyncStorage. */
const SECURE_STORE_SIZE =
  /Value being stored in SecureStore is larger than 2048 bytes/i;
/** Expo Go / New Arch: Perf Monitor is not a TurboModule — harmless lookup noise. */
const PERF_MONITOR_TURBO_NIL =
  /TurboModule.*RCTPerfMonitor.*returned nil|RCTPerfMonitor.*getTurboModule/i;

function isIgnorableDevNoise(text: string): boolean {
  return (
    KEEP_AWAKE_RE.test(text) ||
    EXPO_AV_DEPRECATION.test(text) ||
    EXPO_GO_PUSH_REMOVED.test(text) ||
    EXOPLAYER_WRONG_THREAD.test(text) ||
    SPLASH_VC_MISSING.test(text) ||
    SECURE_STORE_SIZE.test(text) ||
    PERF_MONITOR_TURBO_NIL.test(text)
  );
}

/** Dev-only: expo-av / Expo Go may reject keep-awake - harmless for playback. */
export function installExpoGoNoiseFilters() {
  LogBox.ignoreLogs([
    /\[expo-av\]: Expo AV has been deprecated/,
    KEEP_AWAKE_RE,
    ALLOWS_FULLSCREEN_DEPRECATION,
    EXPO_GO_PUSH_REMOVED,
    EXOPLAYER_WRONG_THREAD,
    SPLASH_VC_MISSING,
    SECURE_STORE_SIZE,
    PERF_MONITOR_TURBO_NIL,
  ]);

  if (!__DEV__) return;

  const origConsoleError = console.error.bind(console);
  const origConsoleWarn = console.warn.bind(console);
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => String(a)).join(' ');
    if (isIgnorableDevNoise(text)) return;
    origConsoleError(...args);
  };
  console.warn = (...args: unknown[]) => {
    const text = args.map((a) => String(a)).join(' ');
    if (isIgnorableDevNoise(text)) return;
    origConsoleWarn(...args);
  };

  // Reload/destroy can surface ExoPlayer thread errors as a RedBox HostFunction exception.
  const errorUtils = (
    globalThis as {
      ErrorUtils?: {
        getGlobalHandler?: () => ((error: Error, isFatal?: boolean) => void) | undefined;
        setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
      };
    }
  ).ErrorUtils;
  if (!errorUtils?.getGlobalHandler || !errorUtils.setGlobalHandler) return;

  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    const message = String(error?.message || error || '');
    if (SPLASH_VC_MISSING.test(message)) {
      return;
    }
    if (Platform.OS === 'android' && EXOPLAYER_WRONG_THREAD.test(message)) {
      return;
    }
    previous?.(error, isFatal);
  });
}

installExpoGoNoiseFilters();
