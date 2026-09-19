import { Platform } from 'react-native';

import { isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';

import { ensureOttCastPermissions } from '@/src/lib/ott-cast-permissions';

let discoveryStarted = false;

type GoogleCastModule = {

  getPlayServicesState: () => Promise<string | null>;

  getCastState: () => Promise<string | null>;

  getDiscoveryManager: () => {

    isRunning: () => Promise<boolean>;

    startDiscovery: () => Promise<void>;

  };

};

function loadGoogleCast(): GoogleCastModule | null {

  try {

    return require('react-native-google-cast').default as GoogleCastModule;

  } catch {

    return null;

  }

}

/** Start scanning for Cast receivers (Chromecast / Cast TV) on the local network. */

export async function ensureOttCastDiscovery(force = false): Promise<void> {

  if (!isGoogleCastNativeAvailable()) return;

  const GoogleCast = loadGoogleCast();

  if (!GoogleCast) return;

  try {

    await ensureOttCastPermissions();

    const { PlayServicesState } = require('react-native-google-cast') as {

      PlayServicesState: { SUCCESS: string };

    };

    if (Platform.OS === 'android') {

      const state = await GoogleCast.getPlayServicesState();

      // Do not block discovery on Play Services dialog — warm CastContext either way.

      if (state && state !== PlayServicesState.SUCCESS) {

        console.warn('[OTT cast] Google Play services not ready:', state);

      }

      try {

        await GoogleCast.getCastState();

      } catch {

        /* CastContext may still initialize when the Cast button mounts. */

      }

    }

    // Android's original startDiscovery was a no-op. The native patch now
    // requests MediaRouter discovery, including after background/resume.

    const discovery = GoogleCast.getDiscoveryManager();

    const running = await discovery.isRunning();

    if (force || !discoveryStarted || !running) {

      await discovery.startDiscovery();

    }

    discoveryStarted = true;

  } catch (err) {

    discoveryStarted = false;

    console.warn('[OTT cast] Discovery failed', err);

  }

}

export function resetOttCastDiscoveryFlag(): void {

  discoveryStarted = false;

}

/** Re-scan the LAN before opening the Cast picker (YouTube-style device list). */

export async function refreshOttCastDiscovery(): Promise<void> {

  resetOttCastDiscoveryFlag();

  await ensureOttCastDiscovery(true);

  // MediaRouter needs a moment after startDiscovery on many OEM phones.

  await new Promise((resolve) => setTimeout(resolve, Platform.OS === 'android' ? 1500 : 600));

}
