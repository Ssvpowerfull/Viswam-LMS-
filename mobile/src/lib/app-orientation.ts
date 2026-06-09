import { Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Default app orientation — portrait for dashboards, login, lists. */
export async function lockAppPortrait(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

/** Landscape for video playback, abacus practice, etc. */
export async function lockLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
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
