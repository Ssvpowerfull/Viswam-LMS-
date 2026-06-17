import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import { isPlaybackOrientationLocked, syncDefaultOrientation } from '@/src/lib/app-orientation';

/** Phones and tablets stay portrait; landscape only during video / abacus playback. */
export function DeviceOrientationManager() {
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isPlaybackOrientationLocked()) return;
      void syncDefaultOrientation(width, height);
    }, 400);

    return () => clearTimeout(timer);
  }, [width, height]);

  return null;
}
