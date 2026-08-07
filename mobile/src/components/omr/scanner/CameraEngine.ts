import { useCallback, useState, type RefObject } from 'react';
import type { CameraView } from 'expo-camera';

/**
 * Camera module — device-level concerns only: lens/picture-size selection
 * (locked once, fixed aspect ratio) and taking stills. No document
 * detection, no quality gating, no scan orchestration.
 */

/** Template canonical aspect ratio (portrait) — the fixed picture size is
 * chosen to match this so the capture frame never changes shape mid-session. */
const TEMPLATE_ASPECT = 1654 / 2339;
/** Comfortably above what OMR needs after crop/enhance — see CameraEngine
 * README note: picking the outright largest available size produces
 * multi-tens-of-MB JPEGs that are slow to encode/upload. */
const TARGET_LONG_EDGE_PX = 3200;

/** No digital zoom, ever — expo `zoom` is 0..1 = fraction of device max
 * zoom, not an optical multiplier. Framing is the teacher's job (move
 * closer), guided by the live overlay. */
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

/** Fixed aspect ratio: picks the picture size closest to the template's
 * aspect ratio, preferring the smallest one that still clears the target
 * resolution. Called once at camera-ready and never re-picked. */
export function pickFixedPictureSize(sizes: string[]): string | undefined {
  const parsed = sizes.map(parseSize).filter((v): v is ParsedSize => v != null);
  if (!parsed.length) return sizes[0];

  const meetsTarget = parsed.filter((p) => p.longEdge >= TARGET_LONG_EDGE_PX);
  const pool = meetsTarget.length ? meetsTarget : parsed;
  return pool.sort((a, b) => a.aspectDiff - b.aspectDiff || a.area - b.area)[0].raw;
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
  onCameraReady: () => Promise<void>;
  onAvailableLensesChanged: (lenses: string[]) => void;
  /** `fast: true` = cheap, low-quality still for the live detection loop,
   * never used as OMR input. Otherwise a full-quality still — quality 1,
   * no compression before server-side processing. */
  captureStill: (opts?: { fast?: boolean }) => Promise<{ uri?: string } | undefined>;
};

export function useCameraEngine(cameraRef: RefObject<CameraView | null>): CameraEngine {
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [sizeLocked, setSizeLocked] = useState(false);

  const onCameraReady = useCallback(async () => {
    try {
      const cam = cameraRef.current;
      if (!sizeLocked) {
        const sizes = await cam?.getAvailablePictureSizesAsync?.();
        if (sizes?.length) {
          setPictureSize(pickFixedPictureSize(sizes));
          setSizeLocked(true); // fixed for the rest of this session
        }
      }
      const lenses = await cam?.getAvailableLensesAsync?.();
      if (lenses?.length) setSelectedLens((prev) => prev || pickMainLens(lenses));
    } catch {
      // Device may not expose sizes/lenses — capture still works at defaults.
    }
  }, [cameraRef, sizeLocked]);

  const onAvailableLensesChanged = useCallback((lenses: string[]) => {
    setSelectedLens((prev) => prev || pickMainLens(lenses));
  }, []);

  const captureStill = useCallback<CameraEngine['captureStill']>(
    async (opts) => {
      if (!cameraRef.current) return undefined;
      if (opts?.fast) {
        return cameraRef.current.takePictureAsync({ quality: 0.3, skipProcessing: true, shutterSound: false });
      }
      return cameraRef.current.takePictureAsync({ quality: 1, shutterSound: false });
    },
    [cameraRef],
  );

  return { pictureSize, selectedLens, onCameraReady, onAvailableLensesChanged, captureStill };
}
