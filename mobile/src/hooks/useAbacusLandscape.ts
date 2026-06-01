import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Lock landscape, hide status bar while practicing; restore on exit. */
export function useAbacusLandscape(enabled: boolean) {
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
