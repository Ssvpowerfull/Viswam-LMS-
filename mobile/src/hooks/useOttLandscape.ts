import { useEffect } from 'react';
import { Platform, StatusBar } from 'react-native';
import { activateKeepAwake, deactivateKeepAwake } from 'expo-keep-awake';

const KEEP_AWAKE_TAG = 'viswam-ott-playback';

/** Immersive playback chrome while OTT plays (app is already landscape). */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    activateKeepAwake(KEEP_AWAKE_TAG);
    StatusBar.setHidden(true, 'fade');

    if (Platform.OS === 'android') {
      StatusBar.setTranslucent(true);
      StatusBar.setBackgroundColor('transparent', true);
    }

    return () => {
      StatusBar.setHidden(false, 'fade');
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [enabled]);
}
