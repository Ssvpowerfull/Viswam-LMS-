import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

let playbackLockCount = 0;

/** True while OTT / abacus video locks landscape — blocks portrait reset. */
export function isPlaybackOrientationLocked(): boolean {
  return playbackLockCount > 0;
}

/** Phones only — portrait dashboards, login, lists. */
export async function lockAppPortrait(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenOrientation.unlockAsync();
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

/**
 * Default orientation by device:
 * - Phone / tablet → portrait (lists, login, OTT browse)
 * - TV → landscape
 * Video playback uses lockLandscapePlayback() separately.
 */
export async function syncDefaultOrientation(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): Promise<void> {
  if (Platform.OS === 'web') return;
  if (playbackLockCount > 0) return;
  const factor = getDeviceFormFactor(width, height);
  try {
    await ScreenOrientation.unlockAsync();
    if (factor === 'tv') {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      return;
    }
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

/** Landscape for video playback, abacus practice, etc. */
export async function lockLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount += 1;
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    return;
  } catch {
    /* ignore */
  }
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_LEFT);
  } catch {
    /* device may block programmatic rotation */
  }
}

/** End landscape playback and restore device-appropriate default orientation. */
export async function releaseLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = Math.max(0, playbackLockCount - 1);
  if (playbackLockCount > 0) return;
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  await syncDefaultOrientation();
}

/** Force portrait immediately (e.g. closing OTT video overlay). */
export async function restorePortraitAfterPlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = 0;
  try {
    await ScreenOrientation.unlockAsync();
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}