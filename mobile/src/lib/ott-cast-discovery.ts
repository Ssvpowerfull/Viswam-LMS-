import { Platform } from 'react-native';
import { isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';

let discoveryStarted = false;

/** Start scanning for Cast receivers (Chromecast / Cast TV) on the local network. */
export async function ensureOttCastDiscovery(): Promise<void> {
  if (!isGoogleCastNativeAvailable() || discoveryStarted) return;

  try {
    const GoogleCast = require('react-native-google-cast').default as {
      getPlayServicesState: () => Promise<string | null>;
      getDiscoveryManager: () => {
        isRunning: () => Promise<boolean>;
        startDiscovery: () => Promise<void>;
      };
    };
    const { PlayServicesState } = require('react-native-google-cast') as {
      PlayServicesState: { SUCCESS: string };
    };

    if (Platform.OS === 'android') {
      const state = await GoogleCast.getPlayServicesState();
      // Never show the Play Services dialog on boot — it freezes some Xiaomi phones.
      if (state && state !== PlayServicesState.SUCCESS) {
        return;
      }
    }

    const discovery = GoogleCast.getDiscoveryManager();
    const running = await discovery.isRunning();
    if (!running) {
      await discovery.startDiscovery();
    }
    discoveryStarted = true;
  } catch {
    discoveryStarted = true;
  }
}

export function resetOttCastDiscoveryFlag(): void {
  discoveryStarted = false;
}
