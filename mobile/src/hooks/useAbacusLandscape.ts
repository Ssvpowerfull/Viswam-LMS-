import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { lockLandscapePlayback, releaseLandscapePlayback } from '@/src/lib/app-orientation';

/** Landscape + hidden status bar during abacus practice; portrait when done. */
export function useAbacusLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    void lockLandscapePlayback();

    try {
      StatusBar.setHidden(true, 'fade');
    } catch {
      /* ignore */
    }

    return () => {
      try {
        StatusBar.setHidden(false, 'fade');
      } catch {
        /* ignore */
      }
      void releaseLandscapePlayback();
    };
  }, [enabled]);
}
