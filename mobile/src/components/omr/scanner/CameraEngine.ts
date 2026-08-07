import { useCallback, useRef, useState, type RefObject } from 'react';
import { Platform } from 'react-native';
import type { CameraView } from 'expo-camera';

/**
 * Camera module — device-level concerns only: lens/picture-size selection
 * (locked once) and taking stills. No document detection / OMR logic.
 *
 * iOS Expo Camera uses named presets (Photo / High / 3840x2160 / …), not the
 * Android WxH list. Preferring "Photo" unlocks gallery-class resolution
 * (full still sensor). The old picker skipped "Photo" and often left the
 * session on a low video-ish preset (~1200px tall).
 */

/** Template canonical aspect (portrait) — used when choosing among WxH sizes. */
const TEMPLATE_ASPECT = 1654 / 2339;
/** Soft cap so we don't encode multi-tens-of-MB stills on high-MP Androids. */
const MAX_LONG_EDGE_PX = 4096;
/** Prefer at least this many pixels on the long edge when WxH sizes exist. */
const MIN_PREFERRED_LONG_EDGE_PX = 2400;

/** No digital zoom — framing is the teacher's job. */
export const CAMERA_ZOOM = 0;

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

/**
 * Pick the highest-quality still size the device exposes.
 * - iOS: prefer "Photo" (full still), then largest WxH, then "High"
 * - Android: prefer largest WxH under the soft cap, near template aspect
 */
export function pickFixedPictureSize(sizes: string[]): string | undefined {
  if (!sizes?.length) return undefined;

  // Full-resolution still preset (iOS AVCaptureSession.Preset.photo).
  const photo = findPreset(sizes, 'Photo');
  if (photo) return photo;

  const parsed = sizes.map(parseSize).filter((v): v is ParsedSize => v != null);
  if (parsed.length) {
    const underCap = parsed.filter((p) => p.longEdge <= MAX_LONG_EDGE_PX);
    const pool = underCap.length ? underCap : parsed;
    const bigEnough = pool.filter((p) => p.longEdge >= MIN_PREFERRED_LONG_EDGE_PX);
    const candidates = bigEnough.length ? bigEnough : pool;
    // Best aspect match, then LARGEST area (not smallest — that was the old bug).
    candidates.sort((a, b) => a.aspectDiff - b.aspectDiff || b.area - a.area);
    const best = candidates[0];
    if (best && best.longEdge >= 1600) return best.raw;
  }

  const high = findPreset(sizes, 'High');
  if (high) return high;

  return parsed.sort((a, b) => b.area - a.area)[0]?.raw || sizes[0];
}

/** Prefer the built-in 1× wide (main) lens — never ultra-wide / 0.5×. */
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

export type CameraEngine = {
  pictureSize: string | undefined;
  selectedLens: string | undefined;
  /** True once we've locked a picture size (or confirmed none are available). */
  pictureSizeReady: boolean;
  ensurePictureSize: () => Promise<void>;
  onCameraReady: () => Promise<void>;
  onAvailableLensesChanged: (lenses: string[]) => void;
  /** `fast: true` = cheap still for live detect only. Otherwise max-quality OMR still. */
  captureStill: (opts?: { fast?: boolean }) => Promise<{ uri?: string; width?: number; height?: number } | undefined>;
};

export function useCameraEngine(cameraRef: RefObject<CameraView | null>): CameraEngine {
  // iOS: start on Photo immediately so the first shutter isn't stuck on .high video preset.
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
          // Keep the Photo default when the device list is empty / unavailable.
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
    // First shutter: give CameraView a beat to apply pictureSize="Photo" / WxH.
    if (!settledOnceRef.current) {
      settledOnceRef.current = true;
      await new Promise((r) => setTimeout(r, 150));
    }
  }, [lockPictureSize]);

  const onAvailableLensesChanged = useCallback((lenses: string[]) => {
    setSelectedLens((prev) => prev || pickMainLens(lenses));
  }, []);

  const captureStill = useCallback<CameraEngine['captureStill']>(
    async (opts) => {
      if (!cameraRef.current) return undefined;
      if (opts?.fast) {
        return cameraRef.current.takePictureAsync({
          quality: 0.3,
          skipProcessing: true,
          shutterSound: false,
        });
      }
      // Full OMR still: max JPEG quality, process for correct orientation,
      // never skipProcessing (that path returns a small/fast preview-class frame).
      return cameraRef.current.takePictureAsync({
        quality: 1,
        skipProcessing: false,
        shutterSound: false,
        exif: true,
      });
    },
    [cameraRef],
  );

  return {
    pictureSize,
    selectedLens,
    pictureSizeReady,
    ensurePictureSize,
    onCameraReady,
    onAvailableLensesChanged,
    captureStill,
  };
}
