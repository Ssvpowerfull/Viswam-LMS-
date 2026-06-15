import { useEffect } from 'react';
import { InteractionManager, Platform, StatusBar } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwakeAsync } from 'expo-keep-awake';
import { lockLandscapePlayback, releaseLandscapePlayback } from '@/src/lib/app-orientation';

const KEEP_AWAKE_TAG = 'viswam-ott-playback';

/** Landscape + keep-awake while video plays; portrait when closed. */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    const interaction = InteractionManager.runAfterInteractions(() => {
      if (cancelled) return;
      void lockLandscapePlayback();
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
      interaction.cancel?.();

      if (Platform.OS === 'android') {
        try {
          StatusBar.setHidden(false, 'fade');
        } catch {
          /* ignore */
        }
      }
      void deactivateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      void releaseLandscapePlayback();
    };
  }, [enabled]);
}
