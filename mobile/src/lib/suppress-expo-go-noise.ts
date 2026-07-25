import { LogBox } from 'react-native';

const KEEP_AWAKE_RE = /Unable to activate keep awake/i;
const EXPO_AV_DEPRECATION = /\[expo-av\]: Expo AV has been deprecated/i;
const ALLOWS_FULLSCREEN_DEPRECATION = /allowsFullscreen.*deprecated/i;
const EXPO_GO_PUSH_REMOVED =
  /Android Push notifications \(remote notifications\).*removed from Expo Go/i;

/** Dev-only: expo-av / Expo Go may reject keep-awake - harmless for playback. */
export function installExpoGoNoiseFilters() {
  LogBox.ignoreLogs([
    /\[expo-av\]: Expo AV has been deprecated/,
    KEEP_AWAKE_RE,
    ALLOWS_FULLSCREEN_DEPRECATION,
    EXPO_GO_PUSH_REMOVED,
  ]);

  if (!__DEV__) return;

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => String(a)).join(' ');
    if (
      KEEP_AWAKE_RE.test(text) ||
      EXPO_AV_DEPRECATION.test(text) ||
      EXPO_GO_PUSH_REMOVED.test(text)
    ) {
      return;
    }
    origConsoleError(...args);
  };
}

installExpoGoNoiseFilters();
