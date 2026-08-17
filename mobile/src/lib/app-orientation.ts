import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

const { OrientationLock } = ScreenOrientation;

let playbackLockCount = 0;
let playbackOrientationDesired = false;

function canProgrammaticallyRotate(): boolean {
  return Platform.OS !== 'web';
}

/** Android TV / Google TV (Platform.isTV) - never force portrait. */
export function isTvDevice(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): boolean {
  if (Platform.isTV) return true;
  return getDeviceFormFactor(width, height) === 'tv';
}

function isLandscapeOrientation(orientation: ScreenOrientation.Orientation): boolean {
  const { Orientation } = ScreenOrientation;
  return (
    orientation === Orientation.LANDSCAPE_LEFT ||
    orientation === Orientation.LANDSCAPE_RIGHT
  );
}

const ANDROID_13 = 33;

/**
 * Fixed landscape on TV (expo LANDSCAPE maps to Android sensorLandscape and can
 * invert 180° on Android 13 boxes). Android 13+ TV uses reverse landscape.
 * Phones/tablets still use sensor landscape.
 */
export function landscapeLockForDevice(): ScreenOrientation.OrientationLock {
  if (!isTvDevice()) return OrientationLock.LANDSCAPE;
  const androidApi =
    Platform.OS === 'android' ? Number.parseInt(String(Platform.Version), 10) : 0;
  return androidApi >= ANDROID_13
    ? OrientationLock.LANDSCAPE_RIGHT
    : OrientationLock.LANDSCAPE_LEFT;
}

/** True while OTT / abacus video locks landscape - blocks portrait reset. */
export function isPlaybackOrientationLocked(): boolean {
  return playbackLockCount > 0 || playbackOrientationDesired;
}

export function markPlaybackOrientationDesired(active: boolean): void {
  playbackOrientationDesired = active;
}

/** Phones only - portrait dashboards, login, lists. TVs stay landscape. */
export async function lockAppPortrait(): Promise<void> {
  if (Platform.OS === 'web' || isPlaybackOrientationLocked()) return;
  if (isTvDevice()) {
    await syncDefaultOrientation();
    return;
  }
  try {
    await ScreenOrientation.unlockAsync();
    await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

/**
 * Default orientation by device.
 * iOS: do not globally lock portrait - it fights Modal + react-native-screens during video.
 */
export async function syncDefaultOrientation(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): Promise<void> {
  if (Platform.OS === 'web' || isPlaybackOrientationLocked()) return;

  if (Platform.OS === 'ios' && !isTvDevice(width, height)) {
    try {
      await ScreenOrientation.unlockAsync();
    } catch {
      /* ignore */
    }
    return;
  }

  const factor = getDeviceFormFactor(width, height);
  const useLandscape = Platform.isTV || factor === 'tv';
  try {
    await ScreenOrientation.unlockAsync();
    if (useLandscape) {
      await ScreenOrientation.lockAsync(landscapeLockForDevice());
      return;
    }
    await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

async function applyLandscapeLock(): Promise<boolean> {
  if (await isDeviceLandscape()) return true;

  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }

  const locks = isTvDevice()
    ? [landscapeLockForDevice()]
    : [
        OrientationLock.LANDSCAPE,
        OrientationLock.LANDSCAPE_LEFT,
        OrientationLock.LANDSCAPE_RIGHT,
      ];

  for (const lock of locks) {
    try {
      await ScreenOrientation.lockAsync(lock);
      await new Promise((resolve) => setTimeout(resolve, Platform.OS === 'ios' ? 280 : 180));
      const current = await ScreenOrientation.getOrientationAsync();
      if (isLandscapeOrientation(current)) return true;
      const { width, height } = Dimensions.get('window');
      if (width > height) return true;
    } catch {
      /* try next lock mode */
    }
  }

  try {
    const current = await ScreenOrientation.getOrientationAsync();
    if (isLandscapeOrientation(current)) return true;
  } catch {
    /* fall through */
  }

  const { width, height } = Dimensions.get('window');
  return width > height;
}

export async function forceLandscapeOrientation(): Promise<boolean> {
  if (!canProgrammaticallyRotate()) return false;
  const attempts = Platform.OS === 'ios' ? 10 : 6;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const ok = await applyLandscapeLock();
    if (ok) return true;
    await new Promise((resolve) => setTimeout(resolve, 180 * (attempt + 1)));
  }
  const { width, height } = Dimensions.get('window');
  return width > height;
}

/** Landscape for video playback. */
export async function lockLandscapePlayback(): Promise<boolean> {
  if (!canProgrammaticallyRotate()) return false;

  playbackLockCount += 1;
  markPlaybackOrientationDesired(true);
  return forceLandscapeOrientation();
}

/** Retry landscape without changing the playback lock counter. */
export async function ensureLandscapeOrientation(): Promise<boolean> {
  if (await isDeviceLandscape()) return true;
  return forceLandscapeOrientation();
}

/** End landscape playback - phones return to portrait; TVs stay landscape. */
export async function releaseLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = Math.max(0, playbackLockCount - 1);
  if (playbackLockCount > 0) return;
  markPlaybackOrientationDesired(false);
  if (!canProgrammaticallyRotate()) return;
  if (isTvDevice()) {
    await syncDefaultOrientation();
    return;
  }
  await lockAppPortrait();
}

/** Force portrait on phones after closing video; TVs stay landscape. */
export async function restorePortraitAfterPlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = 0;
  markPlaybackOrientationDesired(false);
  if (!canProgrammaticallyRotate()) return;
  if (isTvDevice()) {
    await syncDefaultOrientation();
    return;
  }
  try {
    await ScreenOrientation.unlockAsync();
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

export async function isDeviceLandscape(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await ScreenOrientation.getOrientationAsync();
    return isLandscapeOrientation(current);
  } catch {
    const { width, height } = Dimensions.get('window');
    return width > height;
  }
}
