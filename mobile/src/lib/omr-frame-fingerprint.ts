/**
 * Cheap content fingerprint for OMR batch mode — detects when the teacher
 * swapped sheets without clearing the camera frame.
 *
 * Samples the JPEG/PNG as base64 (no decode) plus file size. Different bubble
 * fills change the compressed bytes enough to diverge from the baseline.
 */
import * as FileSystem from 'expo-file-system/legacy';

const SAMPLE_BINS = 48;

export type FrameFingerprint = {
  size: number;
  bins: number[];
};

export async function computeFrameFingerprint(uri: string): Promise<FrameFingerprint | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    const size = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
    const b64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (!b64 || b64.length < SAMPLE_BINS) return null;

    const bins: number[] = [];
    const step = Math.max(1, Math.floor(b64.length / SAMPLE_BINS));
    for (let i = 0; i < SAMPLE_BINS; i++) {
      const start = i * step;
      const end = Math.min(b64.length, start + step);
      let sum = 0;
      let count = 0;
      const stride = Math.max(1, Math.floor((end - start) / 8));
      for (let j = start; j < end; j += stride) {
        sum += b64.charCodeAt(j);
        count += 1;
      }
      bins.push(count ? sum / count : 0);
    }
    return { size, bins };
  } catch {
    return null;
  }
}

/** Relative distance 0..~2. Higher = more different frames. */
export function fingerprintDistance(a: FrameFingerprint, b: FrameFingerprint): number {
  if (a.bins.length !== b.bins.length || a.bins.length === 0) return 1;
  let sum = 0;
  for (let i = 0; i < a.bins.length; i++) {
    const avg = (Math.abs(a.bins[i]) + Math.abs(b.bins[i])) / 2 || 1;
    sum += Math.abs(a.bins[i] - b.bins[i]) / avg;
  }
  const binDist = sum / a.bins.length;
  const sizeAvg = (a.size + b.size) / 2 || 1;
  const sizeDist = Math.abs(a.size - b.size) / sizeAvg;
  return binDist * 0.75 + sizeDist * 0.25;
}

/** Tuned for JPEG quality ~0.25 poll frames of OMR sheets. */
export const SHEET_CHANGE_DISTANCE = 0.085;
