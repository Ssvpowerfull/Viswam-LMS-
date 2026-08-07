import { useCallback, useRef } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { processDocument } from './OmrProcessor';
import { retakeMessage } from './QualityValidator';
import type { ScannerAction } from './ScannerStateMachine';
import type { Quad } from './useCornerDrag';

/** Downloads a server-produced image to a local file so the preview always
 * remounts (Android often keeps showing the previous file:// capture when
 * only the http URI changes). */
async function materializePreview(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const absolute = resolveMediaUrl(url);
  if (!absolute) return null;
  try {
    const base = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!base) return `${absolute}${absolute.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const dest = `${base}omr-${Date.now()}.jpg`;
    const dl = await FileSystem.downloadAsync(absolute, dest);
    if (dl.status >= 200 && dl.status < 300 && dl.uri) return dl.uri;
  } catch {
    // fall through to a cache-busted remote URL below
  }
  return `${absolute}${absolute.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

type Params = {
  assessmentId?: string;
  capturedRollNumbers?: string[];
  onScanned: (result: OmrScanResult, uri: string) => void;
  dispatch: React.Dispatch<ScannerAction>;
  isCancelled: () => boolean;
};

/**
 * Runs OmrProcessor on a captured photo and classifies the response into
 * the next scanner-state-machine action — the one place both an automatic
 * capture and a manual-corner-adjusted capture funnel through, so the
 * result-classification rules (duplicate roll, mismatch, unclear roll,
 * rejected quality) exist in exactly one spot.
 */
export function useSheetProcessing({ assessmentId, capturedRollNumbers, onScanned, dispatch, isCancelled }: Params) {
  const rollsRef = useRef<string[]>(capturedRollNumbers || []);
  rollsRef.current = capturedRollNumbers || [];

  const runProcess = useCallback(
    async (uri: string, manualQuad?: Quad) => {
      let result: OmrScanResult;
      try {
        result = await processDocument({ uri, assessmentId, manualQuad });
      } catch (e) {
        result = { ok: false, error: e instanceof Error ? e.message : 'Could not read this sheet' };
      }
      if (isCancelled()) return;

      const previewUri = (await materializePreview(result.correctedImageUrl)) || uri;

      if (!result.ok) {
        const message = retakeMessage(result.status) || result.error || 'Could not read this sheet';
        dispatch({ type: 'FAILED', uri: previewUri, message });
        return;
      }

      const roll = result.rollNumber?.trim() || null;
      const hasAnswers = Object.values(result.answers || {}).some((opts) => Array.isArray(opts) && opts.length > 0);

      if (!result.rollNumberComplete || !roll) {
        if (!hasAnswers) {
          dispatch({
            type: 'FAILED',
            uri: previewUri,
            message: result.error || 'Roll number not clear. Fill roll bubbles left-to-right.',
          });
          return;
        }
        dispatch({
          type: 'INVALID',
          uri: previewUri,
          roll,
          studentFound: result.studentFound ?? null,
          message: 'Roll unclear — sheet saved; type the roll number below.',
        });
        onScanned(result, uri);
        return;
      }

      if (rollsRef.current.includes(roll)) {
        dispatch({ type: 'DUPLICATE', roll });
        return;
      }

      let mismatch: string | null = null;
      if (result.studentFound === false) mismatch = `Student not found for roll number ${roll}.`;
      else if (result.programMismatch) {
        mismatch = `Program mismatch — scanned "${result.program}", expected "${result.assessmentProgram}".`;
      } else if (result.testNameMismatch) {
        mismatch = `Test name mismatch — scanned "${result.testName}", expected "${result.assessmentTestName}".`;
      }

      if (mismatch) {
        dispatch({ type: 'INVALID', uri: previewUri, roll, studentFound: result.studentFound ?? null, message: mismatch });
        onScanned(result, uri);
        return;
      }

      dispatch({ type: 'SUCCESS', uri: previewUri, roll, studentFound: result.studentFound ?? null });
      onScanned(result, uri);
    },
    [assessmentId, dispatch, isCancelled, onScanned],
  );

  return runProcess;
}
