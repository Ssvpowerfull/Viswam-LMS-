import { Platform, useWindowDimensions } from 'react-native';

export type DeviceFormFactor = 'phone' | 'tablet' | 'tv';

const TABLET_MIN_SHORT_SIDE = 600;

/** Classify device from window size (phones vs tablets / TVs). */
export function getDeviceFormFactor(width: number, height: number): DeviceFormFactor {
  if (Platform.isTV) return 'tv';
  const shortSide = Math.min(width, height);
  const longSide = Math.max(width, height);
  if (shortSide < TABLET_MIN_SHORT_SIDE) return 'phone';
  // Large landscape panels (TV, classroom displays)
  if (longSide >= 1280 && shortSide >= 720) return 'tv';
  return 'tablet';
}

export function useDeviceFormFactor() {
  const { width, height } = useWindowDimensions();
  const formFactor = getDeviceFormFactor(width, height);
  const isLandscape = width > height;
  const isPhone = formFactor === 'phone';
  const isTablet = formFactor === 'tablet';
  const isTv = formFactor === 'tv';
  const isWideLayout = !isPhone;

  const listColumns = isTv
    ? isLandscape
      ? 4
      : 3
    : isTablet
      ? isLandscape
        ? 3
        : 2
      : 1;

  const contentMaxWidth = isPhone ? undefined : isTv ? 1440 : isLandscape ? 1280 : 960;
  const screenPadding = isPhone ? 20 : isTv ? 36 : 28;

  return {
    width,
    height,
    formFactor,
    isLandscape,
    isPhone,
    isTablet,
    isTv,
    isWideLayout,
    listColumns,
    contentMaxWidth,
    screenPadding,
  };
}
