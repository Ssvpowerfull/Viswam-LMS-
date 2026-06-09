import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

let playbackOrientationLocked = false;

/** True while OTT / abacus video locks landscape — blocks portrait reset. */
export function isPlaybackOrientationLocked(): boolean {
  return playbackOrientationLocked;
}

/** Phones only — portrait dashboards, login, lists. */
export async function lockAppPortrait(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

/**
 * Default orientation by device:
 * - Phone → portrait
 * - Tablet / TV → landscape (classroom / living-room layout)
 */
export async function syncDefaultOrientation(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): Promise<void> {
  if (Platform.OS === 'web') return;
  if (playbackOrientationLocked) return;
  const factor = getDeviceFormFactor(width, height);
  try {
    if (factor === 'phone') {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      return;
    }
    await ScreenOrientation.unlockAsync();
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
  } catch {
    /* device may block programmatic rotation */
  }
}

/** Landscape for video playback, abacus practice, etc. */
export async function lockLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackOrientationLocked = true;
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
  playbackOrientationLocked = false;
  await syncDefaultOrientation();
}
