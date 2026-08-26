import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus, useWindowDimensions } from 'react-native';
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
    const aspectFlipped = prev.width > prev.height !== width > height;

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

  // Re-assert landscape when returning to foreground (some boxes reset to portrait).
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state !== 'active' || isPlaybackOrientationLocked()) return;
      void syncDefaultOrientation();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);

  return null;
}
