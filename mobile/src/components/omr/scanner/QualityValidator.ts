import type { OmrValidationStatus } from '@/src/lib/omr-api';

/**
 * QualityValidator (client) — presentation only. The actual measuring
 * (blur, brightness, glare, corner confidence, coverage) happens
 * server-side in backend/omr/quality_validator.py; this module maps the
 * shared status vocabulary to display copy, kept in one place so the live
 * loop and the post-capture retake banner can never say different things
 * for the same status.
 */

const LIVE_MESSAGES: Record<OmrValidationStatus, string> = {
  'no-document': 'Paper not detected',
  'too-far': 'Move closer',
  'partial-corners': 'Fit all 4 corners in frame',
  blurry: 'Hold steady',
  unstable: 'Hold steady',
  dark: 'Too dark',
  glare: 'Reduce glare',
  'low-quality': 'Hold steady',
  ready: 'Hold steady',
  error: 'Checking…',
};

const RETAKE_MESSAGES: Record<OmrValidationStatus, string> = {
  'no-document': 'Paper not detected — align the sheet and try again.',
  'too-far': 'Move closer, then scan again.',
  'partial-corners': 'Fit all 4 corners in frame, then scan again.',
  blurry: 'Hold steady, then scan again.',
  unstable: 'Hold steady, then scan again.',
  dark: 'Too dark — increase lighting, then scan again.',
  glare: 'Reduce glare, then scan again.',
  'low-quality': 'Scan quality is too low. Please scan again.',
  ready: 'Hold steady, then scan again.',
  error: 'Could not check photo — tap again.',
};

function normalize(status: string | null | undefined): OmrValidationStatus | null {
  if (!status) return null;
  // Backend camera pipeline historically used "quality-low".
  const key = status === 'quality-low' ? 'low-quality' : status;
  return key in LIVE_MESSAGES ? (key as OmrValidationStatus) : null;
}

/** Short phrase shown live, under the shutter, while framing the sheet. */
export function liveMessage(status: string | null | undefined): string {
  const key = normalize(status);
  return key ? LIVE_MESSAGES[key] : 'Checking…';
}

/** Fuller sentence shown on the retake banner after a rejected capture. */
export function retakeMessage(status: string | null | undefined): string {
  const key = normalize(status);
  return key ? RETAKE_MESSAGES[key] : 'Scan quality is too low. Please scan again.';
}

export const MOVE_CLOSER_TEXT = 'Move closer';

/** Maps low-level network/server error strings to something a teacher can
 * act on, instead of raw exception text. */
export function networkErrorMessage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (/HTTP 404/i.test(t)) {
    return 'OMR endpoint not found on this server. Use your local backend (port 5000), then reload.';
  }
  if (/HTTP 401|unauthorized/i.test(t)) {
    return 'Session expired. Sign in again, then reopen the scanner.';
  }
  if (/Cannot reach|Network request failed|Failed to fetch/i.test(t)) {
    return 'The sheet could not reach the OMR server. Check your internet connection, switch to stable Wi-Fi if available, and try again.';
  }
  // Only rewrite real engine/runtime failures — do not match every string that
  // merely contains "OMR" (that hid useful scan errors behind this banner).
  if (
    /Failed to run OMR|OMR scanner produced no output|OMR scanner returned invalid JSON|python was not found|No module named ['\"]?cv2|import cv2|OpenCV/i.test(
      t,
    )
  ) {
    return 'Scanner engine is not ready on the server. Check Python/OpenCV on the backend.';
  }
  return t.replace(/\s*API:\s*https?:\/\/\S+/i, '').trim() || t;
}
