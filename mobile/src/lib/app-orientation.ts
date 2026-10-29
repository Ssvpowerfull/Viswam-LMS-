import { Dimensions, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { getDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

const { OrientationLock } = ScreenOrientation;

let playbackLockCount = 0;
let playbackOrientationDesired = false;

function canProgrammaticallyRotate(): boolean {
  return Platform.OS !== 'web';
}

function screenMetrics(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
) {
  const screen = Dimensions.get('screen');
  const screenW = Math.max(1, screen.width || width);
  const screenH = Math.max(1, screen.height || height);
  const shortSide = Math.min(screenW, screenH);
  const longSide = Math.max(screenW, screenH);
  return {
    width,
    height,
    screenW,
    screenH,
    shortSide,
    longSide,
    aspect: longSide / shortSide,
    screenLandscape: screenW > screenH,
    windowLandscape: width > height,
  };
}

/**
 * Classroom IFPs / wall panels / Android TV boxes (e.g. IFP5ed2) are large
 * 16:9-class displays. Many are NOT Platform.isTV, and some report the
 * framebuffer as portrait while the panel is mounted landscape — locking
 * portrait then paints the phone UI sideways on the TV.
 */
export function isLandscapePrimaryDevice(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): boolean {
  if (Platform.isTV) return true;
  if (Platform.OS !== 'android') return false;

  const m = screenMetrics(width, height);

  // 16:9 class (TV / IFP). Use ≥ 1.7 so 16:10 tablets in portrait are not forced.
  const tvOrPanelClass16x9 = m.shortSide >= 700 && m.aspect >= 1.7;
  const largeLandscapePanel =
    m.screenLandscape && m.shortSide >= 600 && m.aspect >= 1.5;

  // Already letterboxed: full screen is landscape but the activity window is portrait.
  const letterboxedPortraitOnLandscape =
    m.screenLandscape && !m.windowLandscape && m.screenW > width * 1.15;

  // Panel mounted landscape but Android still reports portrait screen metrics.
  const portraitReportedLargePanel = !m.windowLandscape && tvOrPanelClass16x9;

  return (
    largeLandscapePanel ||
    letterboxedPortraitOnLandscape ||
    portraitReportedLargePanel
  );
}

/** Android TV / Google TV (Platform.isTV) - never force portrait. */
export function isTvDevice(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): boolean {
  if (Platform.isTV) return true;
  if (isLandscapePrimaryDevice(width, height)) return true;
  return getDeviceFormFactor(width, height) === 'tv';
}

/** TV or IFP / classroom panel — orientation must stay landscape. */
function shouldStayLandscape(
  width = Dimensions.get('window').width,
  height = Dimensions.get('window').height,
): boolean {
  return isTvDevice(width, height) || isLandscapePrimaryDevice(width, height);
}

function isLandscapeOrientation(orientation: ScreenOrientation.Orientation): boolean {
  const { Orientation } = ScreenOrientation;
  return (
    orientation === Orientation.LANDSCAPE_LEFT ||
    orientation === Orientation.LANDSCAPE_RIGHT
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Phones only. TVs and classroom panels must not use this — a fixed left/right
 * lock is 180° from how those boards are mounted.
 */
export function landscapeLockForDevice(): ScreenOrientation.OrientationLock {
  return Platform.OS === 'android'
    ? OrientationLock.LANDSCAPE_LEFT
    : OrientationLock.LANDSCAPE;
}

/**
 * Wall-mounted TVs and classroom panels are already landscape and upright.
 * Forcing LANDSCAPE_LEFT, LANDSCAPE_RIGHT, or sensor landscape overrides the
 * manufacturer rotation and draws the UI upside down. Leave that rotation
 * alone. Native code requests USER_LANDSCAPE for a portrait framebuffer.
 */
async function keepPanelUprightLandscape(): Promise<boolean> {
  const { width, height } = Dimensions.get('window');
  if (width > height) return true;
  await delay(300);
  const next = Dimensions.get('window');
  return next.width > next.height;
}

/**
 * Prefer LANDSCAPE_LEFT first on phones — matches the common clockwise hand
 * turn and avoids a brief upside-down flash when CSS-rotated while the OS catches up.
 * Sensor LANDSCAPE next; RIGHT last.
 */
function landscapeLockCandidates(): ScreenOrientation.OrientationLock[] {
  if (Platform.OS === 'ios') {
    return [
      OrientationLock.LANDSCAPE,
      OrientationLock.LANDSCAPE_LEFT,
      OrientationLock.LANDSCAPE_RIGHT,
    ];
  }
  return [
    OrientationLock.LANDSCAPE_LEFT,
    OrientationLock.LANDSCAPE,
    OrientationLock.LANDSCAPE_RIGHT,
  ];
}

/** True while OTT / abacus video locks landscape - blocks portrait reset. */
export function isPlaybackOrientationLocked(): boolean {
  return playbackLockCount > 0 || playbackOrientationDesired;
}

export function markPlaybackOrientationDesired(active: boolean): void {
  playbackOrientationDesired = active;
}

/** Phones only - portrait dashboards, login, lists. TVs / IFPs stay landscape. */
export async function lockAppPortrait(): Promise<void> {
  if (Platform.OS === 'web' || isPlaybackOrientationLocked()) return;
  if (shouldStayLandscape()) {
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
 * Phones: lock landscape and accept the first direction that makes the window
 * wider than tall. Panels: do not pick a direction — see keepPanelUprightLandscape.
 */
async function lockLandscapeVerified(): Promise<boolean> {
  if (shouldStayLandscape()) {
    return keepPanelUprightLandscape();
  }
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }

  for (const lock of landscapeLockCandidates()) {
    try {
      await ScreenOrientation.lockAsync(lock);
      await delay(Platform.OS === 'ios' ? 280 : 200);
      const { width: w, height: h } = Dimensions.get('window');
      if (w > h) return true;
      try {
        const current = await ScreenOrientation.getOrientationAsync();
        if (isLandscapeOrientation(current) && w >= h) return true;
      } catch {
        /* continue */
      }
    } catch {
      /* try next lock mode */
    }
  }

  const { width: w, height: h } = Dimensions.get('window');
  return w > h;
}

/**
 * Default orientation by device.
 * iOS: do not globally lock portrait - it fights Modal + react-native-screens during video.
 * Android phones → portrait; Android TV + IFP / large landscape panels → landscape.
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

  const useLandscape = shouldStayLandscape(width, height);
  try {
    if (useLandscape) {
      await lockLandscapeVerified();
      return;
    }
    await ScreenOrientation.unlockAsync();
    await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

async function applyLandscapeLock(): Promise<boolean> {
  if (await isDeviceLandscape()) return true;
  return lockLandscapeVerified();
}

export async function forceLandscapeOrientation(): Promise<boolean> {
  if (!canProgrammaticallyRotate()) return false;
  const attempts = Platform.OS === 'ios' ? 10 : 6;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const ok = await applyLandscapeLock();
    if (ok) return true;
    await delay(180 * (attempt + 1));
  }
  const { width, height } = Dimensions.get('window');
  return width > height;
}

/**
 * Immediate unlock → landscape lock before the player UI mounts.
 * Prefer this when the user taps Play so the first frame is already landscape
 * (OttLandscapeStage still CSS-rotates if the OS is slow to rotate).
 */
export async function beginLandscapePlayback(): Promise<void> {
  markPlaybackOrientationDesired(true);
  if (!canProgrammaticallyRotate()) return;
  if (shouldStayLandscape()) {
    await keepPanelUprightLandscape();
    return;
  }
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  try {
    await ScreenOrientation.lockAsync(landscapeLockForDevice());
  } catch {
    /* try force path below */
  }
  void forceLandscapeOrientation();
}

/** Landscape for video playback. */
export async function lockLandscapePlayback(): Promise<boolean> {
  if (!canProgrammaticallyRotate()) return false;

  playbackLockCount += 1;
  markPlaybackOrientationDesired(true);
  if (shouldStayLandscape()) {
    return keepPanelUprightLandscape();
  }
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* ignore */
  }
  return forceLandscapeOrientation();
}

/** Retry landscape without changing the playback lock counter. */
export async function ensureLandscapeOrientation(): Promise<boolean> {
  if (await isDeviceLandscape()) return true;
  return forceLandscapeOrientation();
}

/** End landscape playback - phones return to portrait; TVs / IFPs stay landscape. */
export async function releaseLandscapePlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = Math.max(0, playbackLockCount - 1);
  if (playbackLockCount > 0) return;
  markPlaybackOrientationDesired(false);
  if (!canProgrammaticallyRotate()) return;
  if (shouldStayLandscape()) {
    await syncDefaultOrientation();
    return;
  }
  await lockAppPortrait();
}

/** Force portrait on phones after closing video; TVs / IFPs stay landscape. */
export async function restorePortraitAfterPlayback(): Promise<void> {
  if (Platform.OS === 'web') return;
  playbackLockCount = 0;
  markPlaybackOrientationDesired(false);
  if (!canProgrammaticallyRotate()) return;
  if (shouldStayLandscape()) {
    await syncDefaultOrientation();
    return;
  }
  try {
    await ScreenOrientation.unlockAsync();
    if (Platform.OS === 'ios') {
      await delay(120);
    }
    await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
  } catch {
    /* device may block programmatic rotation */
  }
}

export async function isDeviceLandscape(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const { width, height } = Dimensions.get('window');
  if (width > height) return true;
  try {
    const current = await ScreenOrientation.getOrientationAsync();
    return isLandscapeOrientation(current) && width >= height;
  } catch {
    return false;
  }
}
