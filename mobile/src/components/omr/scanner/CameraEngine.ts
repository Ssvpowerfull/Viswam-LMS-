import { useCallback, useRef, useState, type RefObject } from 'react';
import { Image, Platform } from 'react-native';
import type { CameraView } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';

/**
 * Camera module — device-level concerns only.
 *
 * Live preview uses in-app CameraView (cheap detect loop).
 * OMR shutter opens the **system camera** so stills match gallery quality
 * (~3000px+). In-app Expo stills often land ~1200×1600 and jumble answers.
 * Anything under MIN_OMR_LONG_EDGE_PX is rejected — never decoded as OK.
 */

/** Template canonical aspect (portrait) — used when choosing among WxH sizes. */
const TEMPLATE_ASPECT = 1654 / 2339;
/** Soft cap so we don't encode multi-tens-of-MB stills on high-MP Androids. */
const MAX_LONG_EDGE_PX = 4096;
/** Prefer at least this many pixels on the long edge when WxH sizes exist. */
const MIN_PREFERRED_LONG_EDGE_PX = 2400;
/**
 * Below this, bubble sampling drifts and accuracy collapses (~79% / wrong
 * answers with falsely high confidence). Gallery shots are typically 3000+.
 */
export const MIN_OMR_LONG_EDGE_PX = 2200;

/** No digital zoom — framing is the teacher's job. */
export const CAMERA_ZOOM = 0;

export type CapturedStill = {
  uri: string;
  width?: number;
  height?: number;
};

/** Thrown when a still/upload is under the accuracy floor. */
export class LowResolutionCaptureError extends Error {
  width?: number;
  height?: number;
  constructor(width?: number, height?: number) {
    super(
      'Photo resolution is too low for accurate OMR. Use the full phone camera ' +
        '(not a compressed chat screenshot). Retake so the sheet fills the frame.',
    );
    this.name = 'LowResolutionCaptureError';
    this.width = width;
    this.height = height;
  }
}

/** Resolve width/height for a local image URI (gallery assets sometimes omit size). */
export function getImageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null),
    );
  });
}

/** Throws LowResolutionCaptureError when long edge is known and below the floor. */
export async function assertOmrResolution(
  uri: string,
  width?: number,
  height?: number,
): Promise<{ width?: number; height?: number }> {
  let w = width;
  let h = height;
  if (!w || !h) {
    const size = await getImageSize(uri);
    w = size?.width;
    h = size?.height;
  }
  const longEdge = longEdgeOf(w, h);
  if (longEdge > 0 && longEdge < MIN_OMR_LONG_EDGE_PX) {
    throw new LowResolutionCaptureError(w, h);
  }
  return { width: w, height: h };
}

type ParsedSize = { raw: string; longEdge: number; area: number; aspectDiff: number };

function parseSize(raw: string): ParsedSize | null {
  const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(raw).trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  const longEdge = Math.max(w, h);
  const shortEdge = Math.min(w, h);
  return { raw, longEdge, area: w * h, aspectDiff: Math.abs(shortEdge / longEdge - TEMPLATE_ASPECT) };
}

function findPreset(sizes: string[], name: string): string | undefined {
  const key = name.toLowerCase();
  return sizes.find((s) => String(s).trim().toLowerCase() === key);
}

export function pickFixedPictureSize(sizes: string[]): string | undefined {
  if (!sizes?.length) return undefined;

  const photo = findPreset(sizes, 'Photo');
  if (photo) return photo;

  const parsed = sizes.map(parseSize).filter((v): v is ParsedSize => v != null);
  if (parsed.length) {
    const underCap = parsed.filter((p) => p.longEdge <= MAX_LONG_EDGE_PX);
    const pool = underCap.length ? underCap : parsed;
    const bigEnough = pool.filter((p) => p.longEdge >= MIN_PREFERRED_LONG_EDGE_PX);
    const candidates = bigEnough.length ? bigEnough : pool;
    candidates.sort((a, b) => a.aspectDiff - b.aspectDiff || b.area - a.area);
    const best = candidates[0];
    if (best && best.longEdge >= 1600) return best.raw;
  }

  const high = findPreset(sizes, 'High');
  if (high) return high;

  return parsed.sort((a, b) => b.area - a.area)[0]?.raw || sizes[0];
}

export function pickMainLens(lenses: string[]): string | undefined {
  if (!lenses.length) return undefined;
  const lower = lenses.map((l) => ({ raw: l, key: l.toLowerCase() }));
  const wide = lower.find(
    (l) =>
      l.key.includes('builtinwideanglecamera') ||
      (l.key.includes('wide') && !l.key.includes('ultra') && !l.key.includes('dual')),
  );
  if (wide) return wide.raw;
  const nonUltra = lower.find((l) => !l.key.includes('ultra'));
  return (nonUltra || lower[0]).raw;
}

export function longEdgeOf(width?: number, height?: number): number {
  if (!width || !height) return 0;
  return Math.max(width, height);
}

async function fileSizeKb(uri: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || typeof info.size !== 'number') return null;
    return Math.round(info.size / 1024);
  } catch {
    return null;
  }
}

export type CameraEngine = {
  pictureSize: string | undefined;
  selectedLens: string | undefined;
  pictureSizeReady: boolean;
  ensurePictureSize: () => Promise<void>;
  onCameraReady: () => Promise<void>;
  onAvailableLensesChanged: (lenses: string[]) => void;
  /** Live-loop only — cheap, may be tiny. Never feed to OMR process. */
  captureStill: (opts?: { fast?: boolean }) => Promise<CapturedStill | undefined>;
  /**
   * OMR shutter still — always the in-app CameraView, never the OS camera.
   * Throws LowResolutionCaptureError if the still is under the accuracy floor.
   */
  captureOmrStill: () => Promise<CapturedStill | undefined>;
};

export function useCameraEngine(cameraRef: RefObject<CameraView | null>): CameraEngine {
  const [pictureSize, setPictureSize] = useState<string | undefined>(
    Platform.OS === 'ios' ? 'Photo' : undefined,
  );
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [pictureSizeReady, setPictureSizeReady] = useState(Platform.OS === 'ios');
  const sizeLockedRef = useRef(false);
  const readyRef = useRef(Platform.OS === 'ios');
  const settledOnceRef = useRef(false);

  const lockPictureSize = useCallback(async () => {
    try {
      const cam = cameraRef.current;
      if (!sizeLockedRef.current) {
        const sizes = await cam?.getAvailablePictureSizesAsync?.();
        if (sizes?.length) {
          const picked = pickFixedPictureSize(sizes);
          if (__DEV__) {
            // eslint-disable-next-line no-console
            console.log(`[omr-camera] pictureSize=${picked || '-'} from [${sizes.join(', ')}]`);
          }
          setPictureSize(picked);
          sizeLockedRef.current = true;
        } else if (Platform.OS === 'ios') {
          sizeLockedRef.current = true;
        }
      }
      const lenses = await cam?.getAvailableLensesAsync?.();
      if (lenses?.length) setSelectedLens((prev) => prev || pickMainLens(lenses));
    } catch {
      if (Platform.OS === 'ios') sizeLockedRef.current = true;
    } finally {
      readyRef.current = true;
      setPictureSizeReady(true);
    }
  }, [cameraRef]);

  const onCameraReady = useCallback(async () => {
    await lockPictureSize();
  }, [lockPictureSize]);

  const ensurePictureSize = useCallback(async () => {
    await lockPictureSize();
    if (!settledOnceRef.current) {
      settledOnceRef.current = true;
      // Session preset switch needs a short settle before the first still.
      await new Promise((r) => setTimeout(r, 280));
    }
  }, [lockPictureSize]);

  const onAvailableLensesChanged = useCallback((lenses: string[]) => {
    setSelectedLens((prev) => prev || pickMainLens(lenses));
  }, []);

  const captureStill = useCallback<CameraEngine['captureStill']>(
    async (opts) => {
      if (!cameraRef.current) return undefined;
      if (opts?.fast) {
        const fast = await cameraRef.current.takePictureAsync({
          quality: 0.3,
          skipProcessing: true,
          shutterSound: false,
        });
        if (!fast?.uri) return undefined;
        return { uri: fast.uri, width: fast.width, height: fast.height };
      }
      const full = await cameraRef.current.takePictureAsync({
        quality: 1,
        skipProcessing: false,
        shutterSound: false,
        exif: true,
      });
      if (!full?.uri) return undefined;
      return { uri: full.uri, width: full.width, height: full.height };
    },
    [cameraRef],
  );

  const captureOmrStill = useCallback(async () => {
    // eslint-disable-next-line no-console
    console.log('[omr-debug] CAPTURE_START mode=system-camera');
    // Keep preview picture-size ready for live detect; OMR still comes from OS camera.
    await ensurePictureSize();

    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CAPTURE_FAILED reason=camera-permission-denied');
      throw new Error('Camera permission is required to scan OMR sheets.');
    }

    const picked = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
      exif: true,
    });
    if (picked.canceled || !picked.assets?.length) {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CAPTURE_FAILED reason=system-camera-cancelled');
      return undefined;
    }

    const asset = picked.assets[0];
    if (!asset?.uri) {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CAPTURE_FAILED reason=no-uri-from-system-camera');
      return undefined;
    }

    const sized = await assertOmrResolution(asset.uri, asset.width, asset.height);
    const longEdge = longEdgeOf(sized.width, sized.height);
    const sizeKb = await fileSizeKb(asset.uri);
    // eslint-disable-next-line no-console
    console.log(
      `[omr-debug] CAPTURE_SUCCESS mode=system-camera\n` +
        `[omr-debug] CAPTURE_DIMENSIONS width=${sized.width ?? '?'} height=${sized.height ?? '?'} ` +
        `longEdge=${longEdge} fileSize=${sizeKb != null ? `${sizeKb}KB` : '?'}`,
    );

    return { uri: asset.uri, width: sized.width, height: sized.height };
  }, [ensurePictureSize]);

  return {
    pictureSize,
    selectedLens,
    pictureSizeReady,
    ensurePictureSize,
    onCameraReady,
    onAvailableLensesChanged,
    captureStill,
    captureOmrStill,
  };
}
