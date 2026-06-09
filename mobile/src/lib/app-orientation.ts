import { Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Lock the whole app to landscape (TV / tablet / classroom displays). */
export async function lockAppLandscape(): Promise<void> {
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
