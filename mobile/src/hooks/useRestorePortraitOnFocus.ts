import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { isPlaybackOrientationLocked, syncDefaultOrientation } from '@/src/lib/app-orientation';

/** Restore default orientation when a screen regains focus (portrait on phone, landscape on TV). */
export function useRestorePortraitOnFocus() {
  useFocusEffect(
    useCallback(() => {
      if (!isPlaybackOrientationLocked()) {
        void syncDefaultOrientation();
      }
      return undefined;
    }, []),
  );
}
