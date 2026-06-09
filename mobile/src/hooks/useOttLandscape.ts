import { useEffect } from 'react';
import { Platform, StatusBar } from 'react-native';
import { activateKeepAwake, deactivateKeepAwake } from 'expo-keep-awake';
import { lockLandscapePlayback, releaseLandscapePlayback } from '@/src/lib/app-orientation';

const KEEP_AWAKE_TAG = 'viswam-ott-playback';

/** Landscape + immersive chrome while OTT video plays; portrait when closed. */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void lockLandscapePlayback();
    void activateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});

    try {
      StatusBar.setHidden(true, 'fade');
      if (Platform.OS === 'android') {
        StatusBar.setTranslucent(true);
        StatusBar.setBackgroundColor('transparent', true);
      }
    } catch {
      /* ignore */
    }

    return () => {
      try {
        StatusBar.setHidden(false, 'fade');
      } catch {
        /* ignore */
      }
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
      void releaseLandscapePlayback();
    };
  }, [enabled]);
}
