import { useEffect } from 'react';
import { InteractionManager, Platform, StatusBar } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  beginLandscapePlayback,
  forceLandscapeOrientation,
  isDeviceLandscape,
  lockLandscapePlayback,
  releaseLandscapePlayback,
} from '@/src/lib/app-orientation';

const KEEP_AWAKE_TAG = 'viswam-ott-playback';

function releaseKeepAwake(tag: string) {
  try {
    void Promise.resolve(deactivateKeepAwake(tag)).catch(() => {});
  } catch {
    /* Expo Go may not support keep-awake */
  }
}

/**
 * Landscape + keep-awake for inline previews (learning paths, period content).
 * OTT stream/offline playback uses OttPlaybackModal instead - do not double-lock there.
 */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void beginLandscapePlayback();
    void lockLandscapePlayback();

    let cancelled = false;
    let interactionFinished = false;
    void (async () => {
      for (let attempt = 0; attempt < 8 && !cancelled; attempt += 1) {
        if (await isDeviceLandscape()) return;
        await forceLandscapeOrientation();
        await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
      }
    })();

    const interaction = InteractionManager.runAfterInteractions(() => {
      interactionFinished = true;
      if (cancelled) return;
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

      if (Platform.OS === 'android') {
        try {
          StatusBar.setHidden(true, 'fade');
          StatusBar.setTranslucent(true);
          StatusBar.setBackgroundColor('transparent', true);
        } catch {
          /* ignore */
        }
      }
    });

    return () => {
      cancelled = true;
      if (!interactionFinished) {
        interaction.cancel?.();
      }

      if (Platform.OS === 'android') {
        try {
          StatusBar.setHidden(false, 'fade');
        } catch {
          /* ignore */
        }
      }
      releaseKeepAwake(KEEP_AWAKE_TAG);
      void releaseLandscapePlayback();
    };
  }, [enabled]);
}
