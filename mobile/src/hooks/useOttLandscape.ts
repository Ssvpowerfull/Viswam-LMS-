import { useEffect } from 'react';
import { Platform, StatusBar } from 'react-native';
import { activateKeepAwake, deactivateKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { shouldLockAppPortrait } from '@/src/lib/device-form-factor';

const KEEP_AWAKE_TAG = 'viswam-ott-playback';

async function lockLandscapeForPlayback(): Promise<void> {
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    return;
  } catch {
    /* try single-side lock */
  }
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_LEFT);
  } catch {
    /* device may block programmatic rotation */
  }
}

async function restorePortraitAfterPlayback(): Promise<void> {
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  if (shouldLockAppPortrait()) {
    try {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    } catch {
      /* ignore */
    }
  }
}

/** Landscape + immersive chrome while OTT video plays (TV / tablet / HDMI mirror). */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void lockLandscapeForPlayback();
    activateKeepAwake(KEEP_AWAKE_TAG);
    StatusBar.setHidden(true, 'fade');

    if (Platform.OS === 'android') {
      StatusBar.setTranslucent(true);
      StatusBar.setBackgroundColor('transparent', true);
    }

    return () => {
      StatusBar.setHidden(false, 'fade');
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      void restorePortraitAfterPlayback();
    };
  }, [enabled]);
}
