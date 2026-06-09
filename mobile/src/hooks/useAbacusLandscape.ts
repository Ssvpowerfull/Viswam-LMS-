import { useEffect } from 'react';
import { StatusBar } from 'react-native';

/** Hide status bar during abacus practice (app stays landscape). */
export function useAbacusLandscape(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    StatusBar.setHidden(true, 'fade');

    return () => {
      StatusBar.setHidden(false, 'fade');
    };
  }, [enabled]);
}
