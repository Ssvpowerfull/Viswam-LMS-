import { useCallback, useRef, useState, type RefObject } from 'react';
import { Image, Platform } from 'react-native';
import type { CameraView } from 'expo-camera';
import * as FileSystem from 'expo-file-system/legacy';
import { cameraDeadline } from './cameraDeadline';

/**
 * Camera module — device-level concerns only.
 *
 * Live preview and OMR shutter both use the in-app CameraView.
 * Never redirects to the OS/system camera — teachers stay inside the scanner.
 */

/** Template canonical aspect (portrait) — used when choosing among WxH sizes. */
const TEMPLATE_ASPECT = 1654 / 2339;
/** Soft cap so we don't encode multi-tens-of-MB stills on high-MP Androids. */
const MAX_LONG_EDGE_PX = 4096;
/** Prefer at least this many pixels on the long edge when WxH sizes exist. */
const MIN_PREFERRED_LONG_EDGE_PX = 2400;
/**
 * Soft quality hint only. In-app Expo stills are often ~1200–1600px; do not
 * hard-block capture (that broke scanner + upload). Gallery may still warn.
 */
export const MIN_OMR_LONG_EDGE_PX = 1600;

/** No digital zoom — framing is the teacher's job. */
export const CAMERA_ZOOM = 0;

export type CapturedStill = {
  uri: string;
  width?: number;
  height?: number;
};

/** Thrown when a still/upload is under a soft quality floor (gallery only). */
export class LowResolutionCaptureError extends Error {
  width?: number;
  height?: number;
  constructor(width?: number, height?: number) {
    super(
      'This photo looks too small/compressed for a reliable OMR read. ' +
        'Pick a full-resolution camera photo of the sheet (not a chat screenshot).',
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

  // Prefer explicit WxH sizes by largest area. Named presets like "Photo" on
  // some Expo/Android builds silently return preview-sized stills (~1200px)
  // which wreck OMR — only use them as a last resort.
  const parsed = sizes.map(parseSize).filter((v): v is ParsedSize => v != null);
  if (parsed.length) {
    const underCap = parsed.filter((p) => p.longEdge <= MAX_LONG_EDGE_PX);
    const pool = underCap.length ? underCap : parsed;
    const tiers = [
      pool.filter((p) => p.longEdge >= 3000),
      pool.filter((p) => p.longEdge >= 2400),
      pool.filter((p) => p.longEdge >= 1920),
      pool.filter((p) => p.longEdge >= 1600),
      pool,
    ];
    for (const tier of tiers) {
      if (!tier.length) continue;
      // Largest area first; break ties with template-like aspect.
      tier.sort((a, b) => b.area - a.area || a.aspectDiff - b.aspectDiff);
      return tier[0].raw;
    }
  }

  return findPreset(sizes, 'Photo') || findPreset(sizes, 'High') || sizes[0];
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
  cameraError: string | null;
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
   */
  captureOmrStill: () => Promise<CapturedStill | undefined>;
};

export function useCameraEngine(cameraRef: RefObject<CameraView | null>): CameraEngine {
  const [cameraError, setCameraError] = useState<string | null>(null);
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
        const sizes = await cameraDeadline(Promise.resolve(cam?.getAvailablePictureSizesAsync?.()), 2500);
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
      const lenses = Platform.OS === 'ios' ? await cameraDeadline(Promise.resolve(cam?.getAvailableLensesAsync?.()), 2500) : [];
      if (lenses?.length) setSelectedLens((prev) => prev || pickMainLens(lenses));
    } catch {
      if (Platform.OS === 'ios') sizeLockedRef.current = true;
    } finally {
      readyRef.current = true;
      setPictureSizeReady(true);
    }
  }, [cameraRef]);

  const onCameraReady = useCallback(async () => {
    setCameraError(null);
    settledOnceRef.current = false;
    await lockPictureSize();
  }, [lockPictureSize]);

  const ensurePictureSize = useCallback(async () => {
    await lockPictureSize();
    if (!settledOnceRef.current) {
      settledOnceRef.current = true;
      // Session preset switch needs a settle before the first still.
      await new Promise((r) => setTimeout(r, 450));
    }
  }, [lockPictureSize]);

  const onAvailableLensesChanged = useCallback((lenses: string[]) => {
    setSelectedLens((prev) => prev || pickMainLens(lenses));
  }, []);

  const takePicture = useCallback(async (options: Parameters<CameraView['takePictureAsync']>[0]) => {
    const cam = cameraRef.current;
    if (!cam) return undefined;
    try {
      return await cameraDeadline(cam.takePictureAsync(options), 15000, photo => {
        if (photo?.uri) void FileSystem.deleteAsync(photo.uri, { idempotent: true }).catch(() => {});
      });
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : 'Camera capture failed');
      throw error;
    }
  }, [cameraRef]);

  const captureStill = useCallback<CameraEngine['captureStill']>(
    async (opts) => {
      if (!cameraRef.current) return undefined;
      if (opts?.fast) {
        const fast = await takePicture({
          quality: 0.75,
          skipProcessing: false,
          shutterSound: false,
        });
        if (!fast?.uri) return undefined;
        return { uri: fast.uri, width: fast.width, height: fast.height };
      }
      const full = await takePicture({
        quality: 1,
        skipProcessing: false,
        shutterSound: false,
        exif: true,
      });
      if (!full?.uri) return undefined;
      return { uri: full.uri, width: full.width, height: full.height };
    },
    [cameraRef, takePicture],
  );

  const captureOmrStill = useCallback(async () => {
    // eslint-disable-next-line no-console
    console.log('[omr-debug] CAPTURE_START mode=in-app-camera');
    await ensurePictureSize();
    if (!cameraRef.current) {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CAPTURE_FAILED reason=no-camera-ref');
      return undefined;
    }

    // Live-detect stills are stopped by the caller; brief settle before the OMR still.
    await new Promise((r) => setTimeout(r, 120));
    if (!cameraRef.current) return undefined;

    const shot = await takePicture({
      quality: 1,
      skipProcessing: false,
      shutterSound: false,
      exif: true,
    });
    if (!shot?.uri) {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CAPTURE_FAILED reason=no-uri-from-takePictureAsync');
      return undefined;
    }

    const longEdge = longEdgeOf(shot.width, shot.height);
    const sizeKb = await fileSizeKb(shot.uri);
    // eslint-disable-next-line no-console
    console.log(
      `[omr-debug] CAPTURE_SUCCESS mode=in-app-camera\n` +
        `[omr-debug] CAPTURE_DIMENSIONS width=${shot.width ?? '?'} height=${shot.height ?? '?'} ` +
        `longEdge=${longEdge} fileSize=${sizeKb != null ? `${sizeKb}KB` : '?'} ` +
        `pictureSize=${pictureSize || '-'}`,
    );

    return { uri: shot.uri, width: shot.width, height: shot.height };
  }, [cameraRef, ensurePictureSize, pictureSize, takePicture]);

  return {
    cameraError,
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
