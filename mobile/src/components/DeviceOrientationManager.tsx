import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';
import { isPlaybackOrientationLocked, syncDefaultOrientation } from '@/src/lib/app-orientation';

/** Keeps phones portrait and tablets / TVs in landscape-friendly orientation. */
export function DeviceOrientationManager() {
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (isPlaybackOrientationLocked()) return;
    void syncDefaultOrientation(width, height);
  }, [width, height]);

  return null;
}
