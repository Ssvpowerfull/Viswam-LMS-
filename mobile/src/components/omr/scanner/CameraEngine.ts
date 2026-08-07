import { useCallback, useRef, useState, type RefObject } from 'react';
import { Platform } from 'react-native';
import type { CameraView } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';

/**
 * Camera module — device-level concerns only.
 *
 * Live preview: CameraView. OMR shutter: always the system camera so stills
 * match gallery resolution (Expo Go often caps in-app stills ~1200px).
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
  /** True when we used the OS camera because in-app still was too small. */
  usedSystemCamera?: boolean;
};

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

/** System camera — same full-resolution pipeline as gallery upload. */
export async function captureViaSystemCamera(): Promise<CapturedStill | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const picked = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: false,
    exif: true,
  });
  if (picked.canceled || !picked.assets?.[0]?.uri) return null;
  const asset = picked.assets[0];
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    usedSystemCamera: true,
  };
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
   * OMR shutter still. Uses in-app CameraView first; if Expo Go / the device
   * returns a low-res frame, opens the system camera for a gallery-class shot.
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
    // Always use the OS camera for the OMR still. In-app Expo CameraView
    // stills are often capped (~1200px) in Expo Go and that destroys accuracy.
    // Live preview stays on CameraView; shutter = gallery-class capture.
    await ensurePictureSize();
    const sys = await captureViaSystemCamera();
    if (sys?.uri) {
      if (__DEV__) {
        // eslint-disable-next-line no-console
        console.log(
          `[omr-camera] system still ${sys.width || '?'}x${sys.height || '?'} (forced high-res shutter)`,
        );
      }
      return sys;
    }
    return undefined;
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
