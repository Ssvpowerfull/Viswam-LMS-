import { useCallback, useRef } from 'react';
import { Alert, Image } from 'react-native';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { processDocument } from './OmrProcessor';
import { retakeMessage } from './QualityValidator';
import type { ScannerAction } from './ScannerStateMachine';
import type { Quad } from './useCornerDrag';
import { waitAtLeast } from './unsureQuestions';
import type { RollConflictDecision } from './RollConflictModal';
import { withEditedRoll } from './rollNumberEdit';

/** Statuses where document/corner detection itself is what failed — the
 * teacher needs a framing-specific message, not a generic quality one. */
const CORNER_FAILURE_STATUSES = new Set(['no-document', 'partial-corners']);

/** Cache-bust the server image so Android remounts it without making the
 * teacher wait for a second, blocking download. */
function correctedPreviewUri(url: string | null | undefined): string | null {
  if (!url) return null;
  const absolute = resolveMediaUrl(url);
  if (!absolute) return null;
  return `${absolute}${absolute.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

function imageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null),
    );
  });
}

/** Logs the actual perspective-corrected image dimensions read back off the
 * downloaded preview file — not assumed, not copied from the capture step. */
async function logCorrection(previewUri: string, hasCorrectedImage: boolean) {
  if (!hasCorrectedImage) {
    // eslint-disable-next-line no-console
    console.log('[omr-correction] cornerDetection=failure');
    // eslint-disable-next-line no-console
    console.log('[omr-debug] previewImageSource=original');
    return;
  }
  const size = await imageSize(previewUri);
  const aspectRatio = size && size.height ? (size.width / size.height).toFixed(3) : '?';
  // eslint-disable-next-line no-console
  console.log(
    `[omr-correction] width=${size?.width ?? '?'} height=${size?.height ?? '?'} ` +
      `aspectRatio=${aspectRatio} cornerDetection=success`,
  );
  // eslint-disable-next-line no-console
  console.log(
    `[omr-debug] CORRECTION_PREVIEW_DIMENSIONS width=${size?.width ?? '?'} height=${size?.height ?? '?'}\n` +
      `[omr-debug] previewImageSource=corrected`,
  );
}

function isRollTaken(roll: string, rolls: string[]): boolean {
  const key = roll.trim().toUpperCase();
  if (!key) return false;
  return rolls.some((r) => String(r || '').trim().toUpperCase() === key);
}

type Params = {
  assessmentId?: string;
  section?: string;
  capturedRollNumbers?: string[];
  /** Rolls already submitted for this exam at this school. */
  existingScannedRolls?: string[];
  onScanned: (result: OmrScanResult, uri: string) => void;
  dispatch: React.Dispatch<ScannerAction>;
  isCancelled: () => boolean;
  /** When roll conflicts, let teacher edit roll or discard. */
  reviewRollConflict?: (
    roll: string,
    alreadyOnServer: boolean,
  ) => Promise<RollConflictDecision>;
};

export function useSheetProcessing({
  assessmentId,
  section,
  capturedRollNumbers,
  existingScannedRolls,
  onScanned,
  dispatch,
  isCancelled,
  reviewRollConflict,
}: Params) {
  const rollsRef = useRef<string[]>(capturedRollNumbers || []);
  rollsRef.current = capturedRollNumbers || [];
  const existingRef = useRef<string[]>(existingScannedRolls || []);
  existingRef.current = existingScannedRolls || [];

  const commit = useCallback(
    async (result: OmrScanResult, uri: string, previewUri: string) => {
      let finalResult = result;
      if (isCancelled()) return;

      let roll = finalResult.rollNumber?.trim() || null;
      const hasAnswers = Object.values(finalResult.answers || {}).some(
        (opts) => Array.isArray(opts) && opts.length > 0,
      );

      if (!finalResult.rollNumberComplete || !roll) {
        if (!hasAnswers) {
          dispatch({
            type: 'FAILED',
            uri: previewUri,
            message: finalResult.error || 'Roll number not clear. Fill roll bubbles left-to-right.',
          });
          return;
        }
        dispatch({
          type: 'INVALID',
          uri: previewUri,
          roll,
          studentFound: finalResult.studentFound ?? null,
          message: 'Roll unclear — sheet saved; type the roll number below.',
        });
        onScanned(finalResult, uri);
        return;
      }

      let rollKey = roll.toUpperCase();
      let alreadyCaptured = isRollTaken(roll, rollsRef.current);
      let alreadyOnServer =
        Boolean(finalResult.alreadyScanned) || isRollTaken(roll, existingRef.current);

      if (alreadyOnServer || alreadyCaptured) {
        dispatch({ type: 'DUPLICATE', roll });
        if (!reviewRollConflict) {
          Alert.alert(
            'Already scanned',
            alreadyOnServer
              ? `Roll ${roll} already has a submitted result for this exam. This sheet was not added.`
              : `Roll ${roll} was already scanned in this batch. This sheet was not added.`,
            [{ text: 'OK' }],
          );
          return;
        }

        const decision = await reviewRollConflict(roll, alreadyOnServer);
        if (isCancelled()) return;
        if (decision === 'discard') return;

        const edited = decision.roll.trim();
        if (!edited) return;
        const editedKey = edited.toUpperCase();
        const stillTaken =
          isRollTaken(edited, rollsRef.current) || isRollTaken(edited, existingRef.current);
        if (stillTaken) {
          Alert.alert(
            'Still a duplicate',
            `Roll ${edited} is already used. Discarded this sheet — try again with a different roll.`,
            [{ text: 'OK' }],
          );
          return;
        }

        roll = edited;
        rollKey = editedKey;
        finalResult = withEditedRoll(finalResult, edited);
        alreadyCaptured = false;
        alreadyOnServer = false;
      }

      let mismatch: string | null = null;
      const detectedProgram = finalResult.detectedProgram?.trim() || null;
      const expectedProgram = finalResult.assessmentProgram?.trim() || null;
      const programConf = finalResult.programConfidence ?? 0;

      if (finalResult.studentFound === false) {
        mismatch = `Student not found for roll number ${roll}.`;
      } else if (finalResult.programMismatch) {
        mismatch = `Program mismatch — sheet shows "${detectedProgram || finalResult.program}", but you selected "${expectedProgram}" exam.`;
      } else if (
        detectedProgram &&
        expectedProgram &&
        programConf >= 0.65 &&
        detectedProgram.toLowerCase() !== expectedProgram.toLowerCase()
      ) {
        mismatch = `Program mismatch — sheet shows "${detectedProgram}", but you selected "${expectedProgram}" exam.`;
      } else if (finalResult.rollNeedsReview) {
        mismatch = `Roll ${roll} read with low confidence — please verify the roll bubbles before saving.`;
      }

      if (mismatch) {
        dispatch({
          type: 'INVALID',
          uri: previewUri,
          roll,
          studentFound: finalResult.studentFound ?? null,
          message: mismatch,
        });
        onScanned(finalResult, uri);
        return;
      }

      // eslint-disable-next-line no-console
      console.log('[omr-debug] FINAL_SUCCESS');
      dispatch({
        type: 'SUCCESS',
        uri: previewUri,
        roll,
        studentFound: finalResult.studentFound ?? null,
      });
      onScanned(finalResult, uri);
    },
    [dispatch, isCancelled, onScanned, reviewRollConflict],
  );

  /**
   * Capture → server pipeline, one call. OMR processing currently occurs
   * during this same request as perspective correction (see the
   * ARCHITECTURE NOTE in OmrProcessor.ts for why splitting that is deferred).
   * The UI delays committing/displaying the result until the teacher taps
   * Scan Sheet on the corrected preview — it hands the already-corrected
   * preview + already-decoded result to the confirm-correction screen. No
   * second network call happens on accept.
   */
  const runCapture = useCallback(
    async (uri: string, manualQuad?: Quad) => {
      // eslint-disable-next-line no-console
      console.log(`[omr-debug] PROCESS_START uri=${uri} manualQuad=${manualQuad ? 'yes' : 'no'}`);
      const started = Date.now();
      let result: OmrScanResult;
      try {
        result = await processDocument({ uri, assessmentId, section, manualQuad });
      } catch (e) {
        // eslint-disable-next-line no-console
        console.log(
          `[omr-debug] EXCEPTION name=${e instanceof Error ? e.name : 'Unknown'} ` +
            `message=${e instanceof Error ? e.message : String(e)} ` +
            `stack=${e instanceof Error ? e.stack : '-'}`,
        );
        result = { ok: false, error: e instanceof Error ? e.message : 'Could not read this sheet' };
      }
      await waitAtLeast(started);
      if (isCancelled()) return;

      // eslint-disable-next-line no-console
      console.log('[omr-debug] CORRECTION_PREVIEW_START');
      const previewUri = correctedPreviewUri(result.correctedImageUrl) || uri;
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CORRECTION_PREVIEW_READY');

      const missingCorners = Array.isArray(result.missingCorners) ? result.missingCorners : [];
      // eslint-disable-next-line no-console
      console.log(
        `[omr-debug] cornersDetected=${missingCorners.length === 0} missingCorners=${JSON.stringify(missingCorners)}`,
      );

      if (!result.ok) {
        const cornersMissing =
          CORNER_FAILURE_STATUSES.has(String(result.status || '')) || missingCorners.length > 0;
        const backendError = String(result.error || result.message || '').trim();
        const message = cornersMissing
          ? "Couldn't detect the complete sheet. Please fit all 4 corners and try again."
          : backendError || retakeMessage(result.status) || 'Could not read this sheet';
        // eslint-disable-next-line no-console
        console.log(
          `[omr-debug] FAILED_BRANCH status=${result.status ?? '-'} cornersMissing=${cornersMissing} ` +
            `backendError=${result.error ?? '-'} chosenUiMessage="${message}"`,
        );
        dispatch({ type: 'FAILED', uri: previewUri, message });
        return;
      }

      // A raw-photo fallback would hide failed perspective correction.
      if (!result.correctedImageUrl) {
        dispatch({ type: 'FAILED', uri, message: 'Could not produce a corrected sheet. Retake with the full page visible.' });
        return;
      }

      dispatch({ type: 'CORRECTION_READY', correction: { result, previewUri, rawUri: uri } });
      // Dimension logging is diagnostic only and must not block the UI.
      void logCorrection(previewUri, Boolean(result.correctedImageUrl));
    },
    [assessmentId, dispatch, isCancelled, section],
  );

  /** Teacher tapped "Scan Sheet" on the corrected-preview screen — commits
   * the result already fetched by runCapture. */
  const confirmCorrection = useCallback(
    async (correction: { result: OmrScanResult; previewUri: string; rawUri: string }) => {
      // eslint-disable-next-line no-console
      console.log('[omr-debug] CONFIRM_CORRECTION');
      dispatch({ type: 'ACCEPT_CORRECTION' });
      await commit(correction.result, correction.rawUri, correction.previewUri);
    },
    [commit, dispatch],
  );

  return { runCapture, confirmCorrection };
}
