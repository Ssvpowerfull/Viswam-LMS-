import { useEffect } from 'react';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Lock landscape while practicing with the soroban; restore portrait on exit. */
export function useAbacusLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);

    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    };
  }, [enabled]);
}
