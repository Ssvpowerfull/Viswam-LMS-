import { useEffect, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import { isPlaybackOrientationLocked, syncDefaultOrientation } from '@/src/lib/app-orientation';

const MIN_DIMENSION_DELTA = 80;

/** Phones stay portrait; Android TV + IFP / classroom panels stay landscape. */
export function DeviceOrientationManager() {
  const { width, height } = useWindowDimensions();
  const lastSizeRef = useRef({ width, height });

  useEffect(() => {
    const prev = lastSizeRef.current;
    const widthDelta = Math.abs(width - prev.width);
    const heightDelta = Math.abs(height - prev.height);
    const aspectFlipped =
      (prev.width > prev.height) !== (width > height);

    // Ignore keyboard / minor inset changes - they were re-syncing orientation and re-rendering the tree.
    if (!aspectFlipped && widthDelta < MIN_DIMENSION_DELTA && heightDelta < MIN_DIMENSION_DELTA) {
      return;
    }

    lastSizeRef.current = { width, height };

    const timer = setTimeout(() => {
      if (isPlaybackOrientationLocked()) return;
      void syncDefaultOrientation(width, height);
    }, 400);

    return () => clearTimeout(timer);
  }, [width, height]);

  return null;
}
