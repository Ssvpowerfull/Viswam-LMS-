import { teacherDetectLiveOmrSheet } from '@/src/lib/omr-api';
import type { OmrLiveDetectionResult } from '@/src/lib/omr-api';

export type { OmrLiveDetectionResult };

/**
 * DocumentDetector (client) — the live camera loop's only network seam.
 * All actual detection (largest-quad contour search) runs server-side in
 * backend/omr/document_detector.py; this module just gives the live loop a
 * single named, typed entry point instead of reaching into the raw API
 * client directly.
 */
export function detectDocument(uri: string, signal?: AbortSignal): Promise<OmrLiveDetectionResult> {
  return teacherDetectLiveOmrSheet(uri, signal);
}
