/**
 * Dev-only JS thread stall detector.
 *
 * A 200ms heartbeat measures event-loop drift; when a tick arrives late by
 * more than STALL_MS the JS thread was blocked (long render, JSON.parse,
 * synchronous storage, etc.) and every touch in the app waits that long.
 * Logs land in the Metro terminal so stalls can be correlated with actions.
 */
import { AppState } from 'react-native';

const HEARTBEAT_MS = 200;
const STALL_MS = 250;

let installed = false;

export function installJsStallDetector() {
  if (!__DEV__ || installed) return;
  installed = true;

  let last = Date.now();
  AppState.addEventListener('change', () => {
    last = Date.now();
  });
  setInterval(() => {
    const now = Date.now();
    const drift = now - last - HEARTBEAT_MS;
    last = now;
    // iOS suspends timers while Expo Go is backgrounded. That delay is not a
    // JS-thread stall and should not be reported when the app resumes.
    if (AppState.currentState !== 'active') return;
    if (drift > STALL_MS) {
      // eslint-disable-next-line no-console
      console.log(
        `[perf] JS thread blocked ~${drift}ms (touches were frozen) at ${new Date(now).toLocaleTimeString()}`,
      );
    }
  }, HEARTBEAT_MS);
}
