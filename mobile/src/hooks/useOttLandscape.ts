import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Landscape + hidden status bar while OTT video plays (TV / monitor fullscreen). */
export function useOttLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    StatusBar.setHidden(true, 'fade');

    return () => {
      StatusBar.setHidden(false, 'fade');
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, [enabled]);
}
