import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OmrQuickCheckOverlay, OmrQuickCheckResult, OmrScanResult } from '@/src/lib/omr-api';
import { API_BASE_URL } from '@/src/lib/api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { OmrSheetCropGuide } from '@/src/components/omr/OmrSheetCropGuide';
import { OmrDocumentQuadOverlay } from '@/src/components/omr/OmrDocumentQuadOverlay';
import * as FileSystem from 'expo-file-system/legacy';

/** Wait for sheet detect + crop — do not race this away or the UI keeps the raw photo. */
const QUALITY_GATE_TIMEOUT_MS = 15000;
/** How long success / info banners stay before the shutter is live again. */
const RESUME_DELAY_MS = 1600;
/** How long a failed capture (blur/dark/partial/rejected) stays on screen
 * before the camera auto-resumes live scanning on its own — teachers should
 * never have to tap Retake to keep going, only to skip the wait early. */
const RETAKE_AUTO_RESUME_MS = 2200;
/** Gap between one peek's response and the next firing — a self-throttling
 * chain, not a fixed wall-clock tick, so a slow backend can't pile up
 * requests. Fast enough that auto-capture reaches its stability window
 * (below) inside the ~0.5–0.8s Adobe-Scan-style hold time. */
const PEEK_INTERVAL_MS = 400;
/** Consecutive 'ready' peeks required before auto-capture fires.
 * ~400ms cadence × 2 = 800ms of confirmed fill+corners+focus stability. */
const READY_STABILITY_COUNT = 2;
/** Auto-capture never fires below this document fill fraction, even if the
 * backend reports 'ready' (corners/focus/lighting can all check out on a
 * small, far-away sheet — coverage still has to be reasonable, since with
 * no zoom the only way up from here is the teacher physically moving
 * closer). Well under the 70–85% comfortable target, just a floor against
 * firing on a tiny, distant sheet. */
const MIN_AUTO_CAPTURE_FILL = 0.45;

/**
 * Fixed native 1× — expo `zoom` is 0..1 = fraction of the device max zoom
 * (not an optical multiplier). The camera must never zoom in/out on its
 * own: 0 pins the selected lens (below) at its true native focal length.
 * Framing to the target fill is the teacher's job (move closer/further),
 * guided by OmrSheetCropGuide — never simulated with digital/software zoom.
 */
const CAMERA_ZOOM = 0;

/** Live framing guidance text per quick-check status — same status
 * vocabulary as RETAKE_MESSAGES below, phrased for "while aiming" rather
 * than "after a bad capture". */
const PEEK_STATUS_TEXT: Record<string, string> = {
  searching: 'Align the sheet…',
  'too-far': 'Hold the sheet in frame…',
  'no-corners': 'Fit all 4 corners in frame',
  partial: 'Align the sheet…',
  dark: 'Increase lighting',
  glare: 'Tilt slightly to reduce glare',
  blurry: 'Hold steady…',
  'quality-low': 'Hold steady…',
  ready: 'Hold steady…',
};

function peekStatusText(status: string | null | undefined): string {
  return PEEK_STATUS_TEXT[status || ''] || 'Checking…';
}

/** Prefer the built-in 1× wide (main) lens — never ultra-wide / 0.5×. */
function pickMainLens(lenses: string[]): string | undefined {
  if (!lenses.length) return undefined;
  const lower = lenses.map((l) => ({ raw: l, key: l.toLowerCase() }));
  const prefer = lower.find(
    (l) =>
      l.key.includes('builtinwideanglecamera') ||
      (l.key.includes('wide') && !l.key.includes('ultra') && !l.key.includes('dual')),
  );
  if (prefer) return prefer.raw;
  const avoidUltra = lower.find((l) => !l.key.includes('ultra'));
  return (avoidUltra || lower[0]).raw;
}

const DEFAULT_DEBUG = false;

/** Pull server crop to a local file so the preview always remounts (Android
 * often keeps showing the previous file:// capture when only the http URI changes). */
async function materializeCropPreview(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const absolute = resolveMediaUrl(url);
  if (!absolute) return null;
  try {
    const base = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!base) return `${absolute}${absolute.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const dest = `${base}omr-crop-${Date.now()}.jpg`;
    const dl = await FileSystem.downloadAsync(absolute, dest);
    if (dl.status >= 200 && dl.status < 300 && dl.uri) return dl.uri;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[omr-crop] local download failed, using remote URL', err);
  }
  return `${absolute}${absolute.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

/**
 * Target long-edge resolution for captures — comfortably above what OMR
 * needs (the spec's own target is ~2500–3500px tall after crop/enhance;
 * bubble diameter only needs ~18–25px). Picking the outright *largest*
 * available picture size (the old behavior) can select a 50MP+ mode on a
 * modern phone, producing multi-tens-of-MB JPEGs. Those are slow to encode
 * and upload, and on a real Wi‑Fi connection can get cut short mid-transfer
 * — which lands at the OMR engine as a truncated, half-gray-padded photo,
 * not a framing problem. A confirmed truncated capture (Samsung SM-S938B,
 * forced max picture size) is exactly what surfaced this.
 */
const TARGET_LONG_EDGE_PX = 3200;

function pickTargetPictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((raw) => {
      const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(raw).trim());
      if (!m) return null;
      const w = Number(m[1]);
      const h = Number(m[2]);
      return { raw, longEdge: Math.max(w, h), area: w * h };
    })
    .filter((v): v is { raw: string; longEdge: number; area: number } => v != null);
  if (!parsed.length) return sizes[0];

  // Smallest size whose long edge still clears the target — plenty of
  // resolution for OMR without an oversized file.
  const meetsTarget = parsed
    .filter((p) => p.longEdge >= TARGET_LONG_EDGE_PX)
    .sort((a, b) => a.area - b.area);
  if (meetsTarget.length) return meetsTarget[0].raw;

  // Small sensor / limited size list — nothing reaches the target, so take
  // the largest available instead of under-shooting further.
  return parsed.sort((a, b) => b.area - a.area)[0].raw;
}

type Phase =
  | 'idle'       // camera live, shutter enabled
  | 'checking'   // photo frozen on screen, running the ≤2s blur/quality gate
  | 'scanning'   // gate passed, photo stays frozen, full scan running in backend
  | 'success'    // sheet saved, brief banner, then back to idle
  | 'retake'     // gate failed (blur/dark/partial) — photo stays, Retake button
  | 'duplicate'
  | 'invalid'    // saved but needs review (roll unclear / mismatch)
  | 'failed';    // scan rejected — photo stays, Retake button

/** Reasons the quality gate can fail, mapped to teacher-friendly text. */
const RETAKE_MESSAGES: Record<string, string> = {
  blurry: 'Hold steady — then scan again.',
  dark: 'Increase lighting — then scan again.',
  glare: 'Reduce glare — then scan again.',
  partial: 'Align the sheet — then scan again.',
  'no-corners': 'Fit all 4 corners — then scan again.',
  searching: 'Align the sheet — then scan again.',
  'too-far': 'Keep the full sheet visible, then scan again.',
  'quality-low': 'Scan quality is too low. Please scan again.',
};

function friendlyStatusMessage(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (/HTTP 404/i.test(t)) {
    return 'OMR endpoint not found on this server. Use your local backend (port 5000), then reload.';
  }
  if (/HTTP 401|unauthorized/i.test(t)) {
    return 'Session expired. Sign in again, then reopen the scanner.';
  }
  if (/Cannot reach|Network request failed|Failed to fetch/i.test(t)) {
    return 'Cannot reach the API. Confirm the backend is running on your PC and you are on the same Wi‑Fi.';
  }
  if (/Python|OMR scanner|cv2|OpenCV/i.test(t)) {
    return 'Scanner engine is not ready on the server. Check Python/OpenCV on the backend.';
  }
  return t.replace(/\s*API:\s*https?:\/\/\S+/i, '').trim() || t;
}

type Props = {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** Fast quality check (blur / light / sheet in frame) — no bubble read. */
  quickCheckFn: (uri: string) => Promise<OmrQuickCheckResult>;
  /** One tick of the LIVE framing loop — cheaper than quickCheckFn (never
   * produces a crop). Optional: when omitted, the camera falls back to
   * today's manual-shutter-only behavior (no live status/overlay, no
   * auto-capture) instead of breaking. */
  peekFn?: (uri: string, signal?: AbortSignal) => Promise<OmrQuickCheckResult>;
  /** The real scan, fired after the quality gate passes. */
  scanFn: (uri: string) => Promise<OmrScanResult>;
  /** Called once per successfully scanned sheet; the camera stays open
   * afterwards (batch mode) so the next sheet can be shot immediately. */
  onScanned: (result: OmrScanResult, uri: string) => void;
  /** Roll numbers already captured this batch, for duplicate-scan detection. */
  capturedRollNumbers?: string[];
  /** Force debug logging on/off; defaults to off. */
  debugMode?: boolean;
};

export function OmrCaptureCamera({
  visible,
  title,
  onClose,
  quickCheckFn,
  peekFn,
  scanFn,
  onScanned,
  capturedRollNumbers,
  debugMode: debugModeProp,
}: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [showCropped, setShowCropped] = useState(false);
  const [docOverlay, setDocOverlay] = useState<OmrQuickCheckOverlay | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [liveStatusText, setLiveStatusText] = useState<string | null>(null);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const [lastStudentFound, setLastStudentFound] = useState<boolean | null>(null);
  const [capturedCount, setCapturedCount] = useState(0);
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [selectedLens, setSelectedLens] = useState<string | undefined>(undefined);
  const [debugEnabled, setDebugEnabled] = useState(
    debugModeProp != null ? debugModeProp : DEFAULT_DEBUG,
  );

  const onCameraReady = async () => {
    try {
      const cam = cameraRef.current;
      const sizes = await cam?.getAvailablePictureSizesAsync?.();
      if (sizes?.length) {
        const best = pickTargetPictureSize(sizes);
        if (best) setPictureSize(best);
        if (debugEnabled) {
          // eslint-disable-next-line no-console
          console.log(`[omr-debug] pictureSize=${best || '-'} from ${sizes.length} options`);
        }
      }
      // Prefer 1× main / wide-angle lens (skip ultra-wide) when the API exists.
      const lenses = await cam?.getAvailableLensesAsync?.();
      if (lenses?.length) {
        const main = pickMainLens(lenses);
        if (main) setSelectedLens(main);
        if (debugEnabled) {
          // eslint-disable-next-line no-console
          console.log(`[omr-debug] lenses=${lenses.join('|')} selected=${main || '-'}`);
        }
      }
    } catch {
      // Device may not expose sizes/lenses — capture still works at defaults.
    }
  };

  const phaseRef = useRef<Phase>('idle');
  const cancelledRef = useRef(false);
  const shutterLockRef = useRef(false);
  const capturedRollsRef = useRef<string[]>(capturedRollNumbers || []);
  capturedRollsRef.current = capturedRollNumbers || [];

  // Live framing peek-loop bookkeeping.
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekAbortRef = useRef<AbortController | null>(null);
  const peekGenerationRef = useRef(0);
  const consecutiveReadyRef = useRef(0);

  useEffect(() => {
    if (debugModeProp != null) setDebugEnabled(debugModeProp);
  }, [debugModeProp]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (!visible) return;
    cancelledRef.current = false;
    shutterLockRef.current = false;
    setPhase('idle');
    setPhotoUri(null);
    setShowCropped(false);
    setDocOverlay(null);
    setBannerMessage(null);
    setLastRoll(null);
    setLastStudentFound(null);
    setCapturedCount(0);
    setLiveStatusText(null);
    return () => {
      cancelledRef.current = true;
    };
  }, [visible]);

  /** Drop the frozen photo and return to the live camera. `fromPhase` guards
   * against a stale timer stepping on a newer capture that started in the
   * meantime (e.g. the teacher tapped Retake and shot again before this
   * timer fired) — it only resets if the phase it was scheduled for is
   * still current. */
  const backToIdle = (fromPhase: Phase, delayMs: number = RESUME_DELAY_MS) => {
    setTimeout(() => {
      if (!cancelledRef.current && phaseRef.current === fromPhase) {
        shutterLockRef.current = false;
        setPhotoUri(null);
        setShowCropped(false);
        setDocOverlay(null);
        setBannerMessage(null);
        setPhase('idle');
      }
    }, delayMs);
  };

  /** Manual retake — immediate, no delay. */
  const onRetake = () => {
    if (cancelledRef.current) return;
    shutterLockRef.current = false;
    setPhotoUri(null);
    setShowCropped(false);
    setDocOverlay(null);
    setBannerMessage(null);
    setPhase('idle');
  };

  /** Cancels the pending peek timer and any in-flight peek request, and
   * clears live-guidance UI. Called whenever the loop must stop: phase
   * leaving 'idle', the modal closing, or a manual shutter tap taking over. */
  const stopPeekLoop = () => {
    if (peekTimerRef.current) {
      clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    peekAbortRef.current?.abort();
    peekAbortRef.current = null;
    peekGenerationRef.current += 1; // invalidates any still-in-flight response
    consecutiveReadyRef.current = 0;
    setLiveStatusText(null);
  };

  const schedulePeek = () => {
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    peekTimerRef.current = setTimeout(() => {
      peekTimerRef.current = null;
      void runPeek();
    }, PEEK_INTERVAL_MS);
  };

  /** One tick of the live framing loop: cheap low-res still → peekFn →
   * update live status text + quad overlay → schedule the next tick.
   * Never triggers a capture itself in this phase — see Camera Phase 4. */
  const runPeek = async () => {
    if (!peekFn || cancelledRef.current) return;
    if (phaseRef.current !== 'idle' || shutterLockRef.current) return;
    if (!cameraRef.current) {
      schedulePeek();
      return;
    }
    const myGeneration = peekGenerationRef.current;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        skipProcessing: true,
        shutterSound: false,
      });
      if (
        cancelledRef.current ||
        phaseRef.current !== 'idle' ||
        myGeneration !== peekGenerationRef.current
      ) {
        return;
      }
      if (!photo?.uri) {
        schedulePeek();
        return;
      }

      peekAbortRef.current?.abort();
      const controller = new AbortController();
      peekAbortRef.current = controller;

      const result = await peekFn(photo.uri, controller.signal);
      if (
        controller.signal.aborted ||
        cancelledRef.current ||
        phaseRef.current !== 'idle' ||
        myGeneration !== peekGenerationRef.current
      ) {
        return; // superseded by a newer peek, or the loop stopped meanwhile
      }

      if (result.overlay && (result.overlay.documentQuad || result.overlay.perspectiveQuad)) {
        setDocOverlay(result.overlay);
      } else {
        setDocOverlay(null);
      }
      // No zoom on this camera — 1× only (see CAMERA_ZOOM). When the sheet
      // reads small, tell the teacher to physically move closer instead of
      // simulating closeness with digital/software zoom.
      const fillValue =
        typeof result.fillFraction === 'number' ? result.fillFraction : undefined;
      const tooSmall = fillValue != null && fillValue > 0 && fillValue < MIN_AUTO_CAPTURE_FILL;
      if (tooSmall) {
        setLiveStatusText('Move closer…');
      } else {
        setLiveStatusText(peekStatusText(result.status));
      }

      // A distant sheet can still read 'ready' (sharp, lit, corners found) —
      // never let that alone trigger a shutter the teacher would have to
      // retake for being too small in frame.
      if (result.status === 'ready' && !tooSmall) {
        consecutiveReadyRef.current += 1;
      } else {
        consecutiveReadyRef.current = 0;
      }

      if (consecutiveReadyRef.current >= READY_STABILITY_COUNT) {
        consecutiveReadyRef.current = 0;
        void capturePhotoAndProcess('auto'); // stops the peek loop itself
        return;
      }

      schedulePeek();
    } catch {
      // Transient capture/network hiccup — never let the loop stall.
      if (!cancelledRef.current && phaseRef.current === 'idle') schedulePeek();
    }
  };

  // Starts/stops the peek loop as idle-ness, visibility, and permission
  // change. Runs only while the shutter is actually available to the
  // teacher — no point peeking during checking/scanning/retake/etc.
  useEffect(() => {
    if (visible && phase === 'idle' && permission?.granted && peekFn) {
      schedulePeek();
    } else {
      stopPeekLoop();
    }
    return () => {
      stopPeekLoop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, phase, permission?.granted]);

  /** Quality + Adobe-style crop. Returns retake reason (or null to continue)
   * and the URI to scan (cropped flat sheet when the server produced one). */
  const qualityGate = async (
    uri: string,
  ): Promise<{ retakeReason: string | null; scanUri: string; cropped: boolean }> => {
    try {
      const checkPromise = quickCheckFn(uri);
      const raced = await Promise.race([
        checkPromise.then((r) => ({ kind: 'ok' as const, r })),
        new Promise<{ kind: 'timeout' }>((resolve) =>
          setTimeout(() => resolve({ kind: 'timeout' }), QUALITY_GATE_TIMEOUT_MS),
        ),
      ]);
      // Soft timeout: still wait for the in-flight request so we can show the crop.
      const finalCheck =
        raced.kind === 'ok' ? raced.r : await checkPromise.catch(() => null);
      if (!finalCheck) {
        return {
          retakeReason: 'Could not check photo — tap again',
          scanUri: uri,
          cropped: false,
        };
      }

      // eslint-disable-next-line no-console
      console.log(
        `[omr-crop] gate status=${finalCheck.status} crop=${finalCheck.croppedImageUrl || '-'}`,
      );

      const status = finalCheck.status || '';
      if (status === 'error') {
        return {
          retakeReason: finalCheck.message || 'Could not check photo — tap again',
          scanUri: uri,
          cropped: false,
        };
      }

      if (
        !finalCheck.croppedImageUrl &&
        finalCheck.overlay &&
        (finalCheck.overlay.documentQuad || finalCheck.overlay.perspectiveQuad)
      ) {
        setDocOverlay(finalCheck.overlay);
      }

      // Swap the frozen preview to the perspective-cropped sheet as soon as
      // the server has one — teachers should never keep staring at the desk.
      const cropped = await materializeCropPreview(finalCheck.croppedImageUrl);
      if (cropped) {
        setPhotoUri(cropped);
        setShowCropped(true);
        setDocOverlay(null);
        // eslint-disable-next-line no-console
        console.log(
          `[omr-trace] UI now displaying quick-check crop: server=${finalCheck.croppedImageUrl} local=${cropped} ` +
            `(this exact local URI is what "Reading answers…" shows, and what gets uploaded next as scanUri)`,
        );
      }

      if (status === 'ready') {
        if (!cropped) {
          return {
            retakeReason: 'Scan quality is too low. Please scan again.',
            scanUri: uri,
            cropped: false,
          };
        }
        return {
          retakeReason: null,
          scanUri: cropped,
          cropped: true,
        };
      }
      // Never send the raw camera photo to OMR — only a perspective-corrected
      // sheet crop. Partial / no-corners frames must be rescanned.
      return {
        retakeReason:
          RETAKE_MESSAGES[status] ||
          finalCheck.message ||
          'Scan quality is too low. Please scan again.',
        scanUri: cropped || uri,
        cropped: Boolean(cropped),
      };
    } catch {
      return {
        retakeReason: 'Could not check photo — tap again',
        scanUri: uri,
        cropped: false,
      };
    }
  };

  const runFullScan = async (uri: string) => {
    setPhase('scanning');
    // eslint-disable-next-line no-console
    console.log(
      `[omr-trace] uploading to /omr/scan-preview (source=camera): ${uri} ` +
        `— must be the same URI logged as "UI now displaying quick-check crop" above, never the raw capture.`,
    );
    let result: OmrScanResult;
    try {
      result = await scanFn(uri);
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message : 'Could not read this sheet' };
    }
    if (cancelledRef.current) return;

    // Prefer the final corrected crop; keep the quick-check crop on screen if
    // the scan did not return a new one (never flash back to the desk photo).
    const corrected = await materializeCropPreview(result.correctedImageUrl);
    if (corrected) {
      setPhotoUri(corrected);
      setShowCropped(true);
      setDocOverlay(null);
      // eslint-disable-next-line no-console
      console.log(
        `[omr-trace] UI now displaying final corrected sheet (post-OMR): server=${result.correctedImageUrl} local=${corrected}`,
      );
    }

    if (!result.ok) {
      setBannerMessage(result.error || 'Could not read this sheet');
      setPhase('failed'); // photo stays frozen briefly — auto-resumes, or teacher taps Retake
      backToIdle('failed', RETAKE_AUTO_RESUME_MS);
      return;
    }

    const roll = result.rollNumber?.trim();
    const hasAnswers = Object.values(result.answers || {}).some(
      (opts) => Array.isArray(opts) && opts.length > 0,
    );

    // Incomplete roll: keep the sheet when answers were read — teacher can type
    // the roll on the review list. Only hard-fail when nothing useful was read.
    if (!result.rollNumberComplete || !roll) {
      if (!hasAnswers) {
        setBannerMessage(
          result.error ||
            'Roll number not clear. Fill roll bubbles left-to-right (short rolls OK — leave unused columns blank).',
        );
        setPhase('failed'); // photo stays frozen briefly — auto-resumes, or teacher taps Retake
        backToIdle('failed', RETAKE_AUTO_RESUME_MS);
        return;
      }
      setLastRoll(roll || null);
      setLastStudentFound(result.studentFound ?? null);
      setBannerMessage('Roll unclear — sheet saved; type the roll number below.');
      setPhase('invalid');
      setCapturedCount((n) => n + 1);
      onScanned(result, uri);
      backToIdle('invalid', 2600);
      return;
    }
    if (
      typeof result.scanConfidence === 'number' &&
      result.scanConfidence < 0.45 &&
      !hasAnswers
    ) {
      setBannerMessage(
        result.error ||
          'Scan confidence too low. Retake with better lighting, focus, and the sheet fully in frame.',
      );
      setPhase('failed'); // photo stays frozen briefly — auto-resumes, or teacher taps Retake
      backToIdle('failed', RETAKE_AUTO_RESUME_MS);
      return;
    }
    if (capturedRollsRef.current.includes(roll)) {
      setLastRoll(roll);
      setPhase('duplicate');
      backToIdle('duplicate', 2200);
      return;
    }
    let validationError: string | null = null;
    if (result.studentFound === false) {
      validationError = `Student not found for roll number ${roll}.`;
    } else if (result.programMismatch) {
      validationError = `Program mismatch — scanned "${result.program}", expected "${result.assessmentProgram}".`;
    } else if (result.testNameMismatch) {
      validationError = `Test name mismatch — scanned "${result.testName}", expected "${result.assessmentTestName}".`;
    }

    setLastRoll(roll);
    setLastStudentFound(result.studentFound ?? null);

    if (validationError) {
      setBannerMessage(validationError);
      setPhase('invalid');
      setCapturedCount((n) => n + 1);
      // Still keep the sheet — teacher can review mismatches on the list.
      onScanned(result, uri);
      backToIdle('invalid', 2600);
      return;
    }

    setPhase('success');
    setCapturedCount((n) => n + 1);
    onScanned(result, uri);
    backToIdle('success');
  };

  /** The whole flow behind one capture — manual shutter tap OR the peek
   * loop's auto-trigger: freeze the photo on screen, crop to sheet
   * dimensions, then either ask for a retake or read answers. Both sources
   * go through the exact same confirm-and-scan safety net — the peek loop
   * only decides *when* to fire, it never skips the final quick_check/scan
   * confirmation, so auto-capture can't be less safe than a manual tap. */
  const capturePhotoAndProcess = async (source: 'manual' | 'auto') => {
    if (shutterLockRef.current || phaseRef.current !== 'idle') return;
    if (!cameraRef.current) return;
    shutterLockRef.current = true;
    stopPeekLoop(); // this capture always wins over a pending/in-flight peek
    if (debugEnabled) {
      // eslint-disable-next-line no-console
      console.log(`[omr-debug] capture source=${source}`);
    }
    setBannerMessage(null);
    setPhase('checking');
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 1,
        shutterSound: false,
      });
      if (cancelledRef.current) return;
      if (!photo?.uri) {
        setBannerMessage('Could not capture photo — tap again');
        setPhase('retake');
        backToIdle('retake', RETAKE_AUTO_RESUME_MS);
        return;
      }
      setPhotoUri(photo.uri); // frozen preview until the crop arrives
      setShowCropped(false);
      setDocOverlay(null);

      const gate = await qualityGate(photo.uri);
      if (cancelledRef.current) return;
      if (gate.retakeReason) {
        setBannerMessage(gate.retakeReason);
        setPhase('retake'); // photo stays frozen briefly — auto-resumes, or teacher taps Retake
        backToIdle('retake', RETAKE_AUTO_RESUME_MS);
        return;
      }

      // Prefer the flat cropped sheet for bubble read — never the raw scene.
      if (!gate.cropped) {
        setBannerMessage('Scan quality is too low. Please scan again.');
        setPhase('retake');
        backToIdle('retake', RETAKE_AUTO_RESUME_MS);
        return;
      }
      await runFullScan(gate.scanUri);
    } catch {
      if (!cancelledRef.current) {
        setBannerMessage('Capture failed — tap again');
        setPhase('retake');
        backToIdle('retake', RETAKE_AUTO_RESUME_MS);
      }
    } finally {
      if (phaseRef.current === 'idle') shutterLockRef.current = false;
    }
  };

  const onShutter = () => capturePhotoAndProcess('manual');

  const busy = phase === 'checking' || phase === 'scanning';
  const needsRetake = phase === 'retake' || phase === 'failed';
  /** While busy and no server crop has arrived yet, cover the raw wide
   * capture instead of showing it — see the render-side comment above. */
  const hidingRawPhoto = busy && !showCropped;
  const statusText =
    phase === 'checking'
      ? showCropped
        ? 'Sheet cropped — checking…'
        : 'Detecting sheet edges…'
      : phase === 'scanning'
        ? showCropped
          ? 'Reading answers…'
          : 'Cropping sheet & reading…'
        : liveStatusText ||
          (capturedCount > 0
            ? `${capturedCount} sheet${capturedCount === 1 ? '' : 's'} captured — tap for the next`
            : 'Fit the sheet in the frame, then tap');

  const apiHostLabel = useMemo(() => {
    try {
      return new URL(API_BASE_URL).host;
    } catch {
      return API_BASE_URL;
    }
  }, []);

  let body: ReactNode = null;

  if (!permission) {
    body = (
      <View style={styles.root}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  } else if (!permission.granted) {
    body = (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.permissionBox}>
          <View style={styles.permissionIcon}>
            <Ionicons name="camera-outline" size={36} color="#E8F1FF" />
          </View>
          <Text style={styles.permissionTitle}>Camera access</Text>
          <Text style={styles.permissionText}>
            Allow the camera so teachers can scan OMR answer sheets.
          </Text>
          <Pressable style={styles.permissionBtn} onPress={() => void requestPermission()}>
            <Text style={styles.permissionBtnText}>Allow camera</Text>
          </Pressable>
          <Pressable style={styles.permissionCancel} onPress={onClose}>
            <Text style={styles.permissionCancelText}>Cancel</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  } else {
    body = (
      <View style={styles.root}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          mode="picture"
          animateShutter={false}
          // expo FocusMode: "off" = continuous AF when needed; "on" = focus-once then lock.
          autofocus="off"
          zoom={CAMERA_ZOOM}
          selectedLens={selectedLens}
          pictureSize={pictureSize}
          onAvailableLensesChanged={(ev) => {
            const lenses = ev?.lenses || [];
            const main = pickMainLens(lenses);
            if (main && main !== selectedLens) setSelectedLens(main);
          }}
          onCameraReady={() => void onCameraReady()}
        />

        {/* Guide only while live — hide once a photo is frozen for check/scan. */}
        {!photoUri && phase === 'idle' ? <OmrSheetCropGuide /> : null}

        {/* Never show the raw wide desk/background shot — only the flat,
         * perspective-corrected sheet crop. Until that crop arrives, cover
         * the raw frame with a plain "scanning" card instead (still frozen —
         * the live camera behind it keeps moving, which would desync from
         * the corner overlay computed for the still). On failure, the raw
         * photo is shown so the teacher can see what went wrong. */}
        {photoUri && !hidingRawPhoto ? (
          <Image
            key={photoUri}
            source={{ uri: photoUri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}

        {hidingRawPhoto ? (
          <View style={styles.scanningCover} pointerEvents="none">
            <View style={styles.scanningCard}>
              <ActivityIndicator color="#fff" size="large" />
              <Text style={styles.scanningCardText}>Scanning your sheet…</Text>
            </View>
          </View>
        ) : null}

        {!showCropped && !hidingRawPhoto && docOverlay ? (
          <OmrDocumentQuadOverlay
            quad={docOverlay.documentQuad || docOverlay.perspectiveQuad}
            imageWidth={docOverlay.imageWidth}
            imageHeight={docOverlay.imageHeight}
            fit={photoUri ? 'contain' : 'cover'}
          />
        ) : null}

        <LinearGradient
          colors={['rgba(5,10,20,0.72)', 'transparent', 'transparent', 'rgba(5,10,20,0.78)']}
          locations={[0, 0.22, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <SafeAreaView style={StyleSheet.absoluteFill} edges={['bottom']} pointerEvents="box-none">
          <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close camera">
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {title || 'OMR Scanner'}
              </Text>
              {typeof __DEV__ !== 'undefined' && __DEV__ ? (
                <Text style={styles.headerApi} numberOfLines={1}>
                  API · {apiHostLabel}
                </Text>
              ) : null}
            </View>
            <Pressable
              style={[styles.closeBtn, debugEnabled && styles.debugBtnActive]}
              onPress={() => setDebugEnabled((v) => !v)}
              accessibilityLabel="Toggle OMR debug logging"
            >
              <Ionicons name="bug-outline" size={18} color={debugEnabled ? '#0B1220' : '#fff'} />
            </Pressable>
          </View>

          <View style={styles.spacer} pointerEvents="none" />

          {phase === 'retake' && bannerMessage ? (
            <View style={[styles.banner, styles.bannerWarn]}>
              <Ionicons name="refresh-circle-outline" size={20} color="#fff" />
              <Text style={styles.bannerText}>{bannerMessage}</Text>
            </View>
          ) : phase === 'failed' && bannerMessage ? (
            <View style={[styles.banner, styles.bannerDanger]}>
              <Ionicons name="alert-circle" size={18} color="#fff" />
              <View style={styles.bannerTextWrap}>
                <Text style={styles.bannerText}>
                  {friendlyStatusMessage(bannerMessage) || bannerMessage}
                </Text>
                <Text style={styles.bannerSub}>Tap Retake to try again.</Text>
              </View>
            </View>
          ) : phase === 'invalid' && bannerMessage ? (
            <View style={[styles.banner, styles.bannerWarn]}>
              <Ionicons name="warning-outline" size={18} color="#fff" />
              <View style={styles.bannerTextWrap}>
                <Text style={styles.bannerText}>{bannerMessage}</Text>
                <Text style={styles.bannerSub}>Saved for review — fix before submit.</Text>
              </View>
            </View>
          ) : phase === 'duplicate' ? (
            <View style={[styles.banner, styles.bannerWarn]}>
              <Ionicons name="copy-outline" size={18} color="#fff" />
              <Text style={styles.bannerText}>
                Already scanned{lastRoll ? ` · Roll ${lastRoll}` : ''}
              </Text>
            </View>
          ) : phase === 'success' ? (
            <View
              style={[
                styles.banner,
                lastStudentFound === false ? styles.bannerWarn : styles.bannerSuccess,
              ]}
            >
              <Ionicons
                name={lastStudentFound === false ? 'warning-outline' : 'checkmark-circle'}
                size={18}
                color="#fff"
              />
              <Text style={styles.bannerText}>
                Captured{lastRoll ? ` · Roll ${lastRoll}` : ''}
                {lastStudentFound === false ? ' · student not found' : ''}
              </Text>
            </View>
          ) : null}

          <View style={styles.footer}>
            {needsRetake ? (
              <Pressable
                style={styles.retakeBtn}
                onPress={onRetake}
                accessibilityLabel="Retake photo"
              >
                <Ionicons name="camera-reverse-outline" size={22} color="#0B1220" />
                <Text style={styles.retakeBtnText}>Retake</Text>
              </Pressable>
            ) : (
              <>
                <View style={styles.statusPill}>
                  {busy ? (
                    <ActivityIndicator color="#fff" size="small" style={{ marginRight: 10 }} />
                  ) : null}
                  <Text style={styles.statusText}>{statusText}</Text>
                </View>

                {phase === 'idle' ? (
                  <Pressable
                    style={styles.shutterOuter}
                    onPress={() => void onShutter()}
                    accessibilityLabel="Capture OMR sheet"
                  >
                    <View style={styles.shutterInner} />
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      {body}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050A14' },
  scanningCover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#050A14',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  scanningCard: {
    alignItems: 'center',
    gap: 14,
  },
  scanningCardText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
    zIndex: 20,
  },
  closeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,14,28,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  debugBtnActive: {
    backgroundColor: '#7DD3FC',
  },
  headerText: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: 'rgba(8,14,28,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 2,
  },
  headerTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  headerApi: { color: 'rgba(226,232,240,0.65)', fontSize: 11, fontWeight: '600' },
  spacer: { flex: 1 },
  banner: {
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerDanger: { backgroundColor: 'rgba(185,28,28,0.92)' },
  bannerWarn: { backgroundColor: 'rgba(180,120,20,0.92)' },
  bannerSuccess: { backgroundColor: 'rgba(6,95,70,0.92)' },
  bannerTextWrap: { flex: 1, gap: 2 },
  bannerText: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 18, flexShrink: 1 },
  bannerSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '500' },
  footer: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 14,
  },
  statusPill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8,14,28,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  statusText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'left',
    lineHeight: 18,
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5,
    borderColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  retakeBtn: {
    minWidth: 180,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 28,
    paddingVertical: 15,
    borderRadius: 16,
  },
  retakeBtnText: {
    color: '#0B1220',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  permissionIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginBottom: 4,
  },
  permissionTitle: { color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
  permissionText: { color: 'rgba(248,250,252,0.75)', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  permissionBtn: {
    marginTop: 8,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
  },
  permissionBtnText: { color: '#0B1220', fontWeight: '800', fontSize: 14 },
  permissionCancel: { paddingVertical: 10 },
  permissionCancelText: { color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '600' },
});
