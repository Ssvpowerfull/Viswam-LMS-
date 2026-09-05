import { useEffect, useReducer, useRef } from 'react';
import type { OmrScanResult } from '@/src/lib/omr-api';

/**
 * ScannerStateMachine — a useReducer-based state machine (discriminated
 * union actions/states) for the capture → process → classify flow. Pure
 * state transitions live in the reducer; the phase-based "auto-resume to
 * idle" timing lives in a separate effect hook below, so side effects never
 * mix into the transition logic itself.
 */

export type ScannerPhase =
  | 'idle'
  | 'review-capture'
  | 'processing'
  | 'manual-adjust'
  | 'confirm-correction'
  | 'success'
  | 'duplicate'
  | 'invalid'
  | 'failed';

/** The already-fetched result awaiting the teacher's Retake/Scan Sheet
 * decision on the perspective-corrected preview. No second network call is
 * made on confirm — the scan already ran server-side alongside correction. */
export type PendingCorrection = {
  result: OmrScanResult;
  previewUri: string;
  rawUri: string;
};

export type BannerKind = 'success' | 'warn' | 'danger';

export type ManualSeed = {
  quad: number[][] | null;
  imageWidth?: number;
  imageHeight?: number;
};

export type ScannerState = {
  phase: ScannerPhase;
  photoUri: string | null;
  banner: { kind: BannerKind; message: string; sub?: string } | null;
  lastRoll: string | null;
  lastStudentFound: boolean | null;
  capturedCount: number;
  manualSeed: ManualSeed | null;
  pendingCorrection: PendingCorrection | null;
};

const initialState: ScannerState = {
  phase: 'idle',
  photoUri: null,
  banner: null,
  lastRoll: null,
  lastStudentFound: null,
  capturedCount: 0,
  manualSeed: null,
  pendingCorrection: null,
};

export type ScannerAction =
  | { type: 'CAPTURED'; uri: string }
  | { type: 'REVIEW_CAPTURE'; uri: string }
  | { type: 'CORRECTION_READY'; correction: PendingCorrection }
  | { type: 'ACCEPT_CORRECTION' }
  | { type: 'SUCCESS'; uri: string; roll: string | null; studentFound: boolean | null; warning?: string }
  | { type: 'INVALID'; uri: string; roll: string | null; studentFound: boolean | null; message: string }
  | { type: 'DUPLICATE'; roll: string }
  | { type: 'FAILED'; uri: string | null; message: string }
  | { type: 'RETAKE' }
  | { type: 'BACK_TO_IDLE' }
  | { type: 'OPEN_MANUAL_ADJUST'; seed: ManualSeed }
  | { type: 'CANCEL_MANUAL_ADJUST' };

function rollBanner(roll: string | null, studentFound: boolean | null): string {
  const base = `Captured${roll ? ` · Roll ${roll}` : ''}`;
  return studentFound === false ? `${base} · student not found` : base;
}

export function scannerReducer(state: ScannerState, action: ScannerAction): ScannerState {
  switch (action.type) {
    case 'REVIEW_CAPTURE':
      return { ...state, phase: 'review-capture', photoUri: action.uri, banner: null, pendingCorrection: null };
    case 'CAPTURED':
      return { ...state, phase: 'processing', photoUri: action.uri, banner: null, pendingCorrection: null };
    case 'CORRECTION_READY':
      return {
        ...state,
        phase: 'confirm-correction',
        photoUri: action.correction.previewUri,
        banner: null,
        pendingCorrection: action.correction,
      };
    case 'ACCEPT_CORRECTION':
      return { ...state, phase: 'processing', banner: null };
    case 'SUCCESS':
      return {
        ...state,
        phase: 'success',
        photoUri: action.uri,
        lastRoll: action.roll,
        lastStudentFound: action.studentFound,
        capturedCount: state.capturedCount + 1,
        banner: action.warning
          ? {
              kind: 'warn',
              message: action.warning,
              sub: 'Sheet saved — you can still submit.',
            }
          : {
              kind: action.studentFound === false ? 'warn' : 'success',
              message: rollBanner(action.roll, action.studentFound),
            },
      };
    case 'INVALID':
      return {
        ...state,
        phase: 'invalid',
        photoUri: action.uri,
        lastRoll: action.roll,
        lastStudentFound: action.studentFound,
        capturedCount: state.capturedCount + 1,
        banner: { kind: 'warn', message: action.message, sub: 'Saved for review — fix before submit.' },
      };
    case 'DUPLICATE':
      return {
        ...state,
        phase: 'duplicate',
        lastRoll: action.roll,
        banner: { kind: 'warn', message: `Already scanned · Roll ${action.roll}` },
      };
    case 'FAILED':
      return {
        ...state,
        phase: 'failed',
        photoUri: action.uri ?? state.photoUri,
        banner: { kind: 'danger', message: action.message, sub: 'Tap Retake to try again.' },
      };
    case 'RETAKE':
    case 'BACK_TO_IDLE':
      return { ...initialState, capturedCount: state.capturedCount };
    case 'OPEN_MANUAL_ADJUST':
      return { ...state, phase: 'manual-adjust', banner: null, manualSeed: action.seed };
    case 'CANCEL_MANUAL_ADJUST':
      return { ...state, phase: 'failed', manualSeed: null };
    default:
      return state;
  }
}

export function useScannerState() {
  return useReducer(scannerReducer, initialState);
}

/** How long each terminal phase's banner stays up before the camera
 * auto-resumes live scanning on its own — teachers should never have to tap
 * Retake to keep going, only to skip the wait early. */
const AUTO_RESUME_DELAY_MS: Partial<Record<ScannerPhase, number>> = {
  success: 1600,
  invalid: 2600,
  duplicate: 2200,
};

/** Side-effect layer: watches the current phase and dispatches BACK_TO_IDLE
 * after that phase's delay, guarding against a stale timer firing after a
 * newer capture already moved the phase on. */
export function useAutoResume(phase: ScannerPhase, dispatch: React.Dispatch<ScannerAction>) {
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const delay = AUTO_RESUME_DELAY_MS[phase];
    if (!delay) return undefined;
    const timer = setTimeout(() => {
      if (phaseRef.current === phase) dispatch({ type: 'BACK_TO_IDLE' });
    }, delay);
    return () => clearTimeout(timer);
  }, [phase, dispatch]);
}
