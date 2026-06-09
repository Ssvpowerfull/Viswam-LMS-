import { Dimensions, Platform } from 'react-native';

/** Tablets, large phones in desktop mode, and TV sideloads — skip portrait lock. */
export function isTabletOrLargeScreen(): boolean {
  if (Platform.OS === 'web') return false;
  const { width, height } = Dimensions.get('window');
  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);
  // 600dp+ shortest side ≈ tablet; very wide = likely TV / external display mirror
  return minDim >= 600 || maxDim / Math.max(minDim, 1) >= 1.6;
}

export function shouldLockAppPortrait(): boolean {
  return !isTabletOrLargeScreen();
}
