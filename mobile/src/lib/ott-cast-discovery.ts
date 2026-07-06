import { Platform } from 'react-native';
import GoogleCast, { PlayServicesState } from 'react-native-google-cast';
import { isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';

let discoveryStarted = false;

/** Start scanning for Cast receivers (Chromecast / Cast TV) on the local network. */
export async function ensureOttCastDiscovery(): Promise<void> {
  if (!isGoogleCastNativeAvailable() || discoveryStarted) return;

  try {
    if (Platform.OS === 'android') {
      const state = await GoogleCast.getPlayServicesState();
      if (state && state !== PlayServicesState.SUCCESS) {
        await GoogleCast.showPlayServicesErrorDialog(state);
        return;
      }
    }

    if (Platform.OS === 'ios') {
      const discovery = GoogleCast.getDiscoveryManager();
      const running = await discovery.isRunning();
      if (!running) {
        await discovery.startDiscovery();
      }
    }

    discoveryStarted = true;
  } catch {
    // Discovery may already be running from native init — safe to ignore.
    discoveryStarted = true;
  }
}

export function resetOttCastDiscoveryFlag(): void {
  discoveryStarted = false;
}
