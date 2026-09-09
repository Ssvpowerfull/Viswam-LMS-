import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { teacherDetectLiveOmrSheet } from '@/src/lib/omr-api';
import type { OmrLiveDetectionResult } from '@/src/lib/omr-api';

export type { OmrLiveDetectionResult };

/** Shrink live frames before upload so detect-live stays interactive on Wi‑Fi. */
async function shrinkForLiveDetect(uri: string): Promise<string> {
  try {
    const out = await manipulateAsync(uri, [{ resize: { width: 960 } }], {
      compress: 0.55,
      format: SaveFormat.JPEG,
    });
    return out.uri || uri;
  } catch {
    return uri;
  }
}

/**
 * DocumentDetector (client) — the live camera loop's only network seam.
 * All actual detection runs server-side; this only ships a small JPEG.
 */
export async function detectDocument(uri: string, signal?: AbortSignal): Promise<OmrLiveDetectionResult> {
  const smallUri = await shrinkForLiveDetect(uri);
  return teacherDetectLiveOmrSheet(smallUri, signal);
}
