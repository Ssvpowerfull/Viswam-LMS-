import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { isPlaybackOrientationLocked, lockAppPortrait } from '@/src/lib/app-orientation';

/** Restore portrait when a screen regains focus (e.g. after closing OTT video). */
export function useRestorePortraitOnFocus() {
  useFocusEffect(
    useCallback(() => {
      if (!isPlaybackOrientationLocked()) {
        void lockAppPortrait();
      }
      return undefined;
    }, []),
  );
}
