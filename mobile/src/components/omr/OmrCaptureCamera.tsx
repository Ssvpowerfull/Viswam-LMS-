import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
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
import type {
  OmrQuickCheckOverlay,
  OmrQuickCheckResult,
  OmrQuickCheckStage,
  OmrScanResult,
} from '@/src/lib/omr-api';
import { API_BASE_URL } from '@/src/lib/api';
import {
  computeFrameFingerprint,
  fingerprintDistance,
  SHEET_CHANGE_DISTANCE,
  type FrameFingerprint,
} from '@/src/lib/omr-frame-fingerprint';
import { OmrDebugOverlay } from './OmrDebugOverlay';
import { OmrEdgeOverlay } from './OmrEdgeOverlay';

/** A4-portrait-ish guide frame so the sheet (and its 4 corner registration
 * squares) lands roughly where the scanner expects them. */
const FRAME_ASPECT = 0.72;

/** Silent status polls. */
const POLL_INTERVAL_MS = 450;
/** Hold sheet steady this long after "ready" before auto-capture. */
const STABILITY_MS = 700;
const RESUME_DELAY_MS = 1800;
/** After fail/duplicate, block auto-capture so the same sheet isn't re-fired. */
const CAPTURE_COOLDOWN_MS = 2500;
/** Consecutive empty / changed polls before leaving awaitingRemoval. */
const EXIT_STREAK_NEEDED = 2;

const DEFAULT_DEBUG = false;

type Phase =
  | 'polling'
  | 'capturing'
  | 'scanning'
  | 'success'
  | 'duplicate'
  | 'failed'
  | 'invalid'
  | 'awaitingRemoval';

const STATUS_MESSAGES: Record<string, string> = {
  searching: 'Looking for the answer sheet…',
  'no-corners': 'Sheet corners not visible',
  partial: 'Fit the full sheet inside the frame',
  dark: 'Need more light',
  glare: 'Reduce glare on the paper',
  blurry: 'Hold steady — image is blurry',
  ready: 'Sheet detected — hold still',
  error: 'Cannot reach scanner',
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
  // Drop long "API: http://…" tails for the main label
  return t.replace(/\s*API:\s*https?:\/\/\S+/i, '').trim() || t;
}

function statusTone(
  phase: Phase,
  statusKey: string,
): 'neutral' | 'searching' | 'ready' | 'success' | 'warn' | 'danger' {
  if (phase === 'success' || phase === 'awaitingRemoval') return 'success';
  if (phase === 'duplicate' || phase === 'invalid') return 'warn';
  if (phase === 'failed' || statusKey === 'error') return 'danger';
  if (statusKey === 'ready' || phase === 'capturing' || phase === 'scanning') return 'ready';
  if (statusKey === 'dark' || statusKey === 'glare' || statusKey === 'blurry' || statusKey === 'partial') {
    return 'warn';
  }
  return 'searching';
}

type Props = {
  visible: boolean;
  title?: string;
  onClose: () => void;
  /** Lightweight per-frame check driving the live status text — no bubble read. */
  quickCheckFn: (uri: string) => Promise<OmrQuickCheckResult>;
  /** The real scan, fired once detection is stable. */
  scanFn: (uri: string) => Promise<OmrScanResult>;
  /** Called once per successfully scanned sheet; the camera stays open
   * afterwards (batch mode) so the next sheet can be placed immediately. */
  onScanned: (result: OmrScanResult, uri: string) => void;
  /** Roll numbers already captured this batch, for duplicate-scan detection. */
  capturedRollNumbers?: string[];
  /** Force debug overlay on/off; defaults to __DEV__. */
  debugMode?: boolean;
};

export function OmrCaptureCamera({
  visible,
  title,
  onClose,
  quickCheckFn,
  scanFn,
  onScanned,
  capturedRollNumbers,
  debugMode: debugModeProp,
}: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [phase, setPhase] = useState<Phase>('polling');
  const [statusKey, setStatusKey] = useState<string>('searching');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const [lastStudentFound, setLastStudentFound] = useState<boolean | null>(null);
  const [debugEnabled, setDebugEnabled] = useState(
    debugModeProp != null ? debugModeProp : DEFAULT_DEBUG,
  );
  const debugEnabledRef = useRef(debugEnabled);
  debugEnabledRef.current = debugEnabled;
  const [pipelineStages, setPipelineStages] = useState<OmrQuickCheckStage[]>([]);
  const [pipelineOverlay, setPipelineOverlay] = useState<OmrQuickCheckOverlay | null>(null);
  const [blockingStage, setBlockingStage] = useState<string | null>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  const phaseRef = useRef<Phase>('polling');
  const readySinceRef = useRef<number | null>(null);
  const pollingRef = useRef(false);
  const cancelledRef = useRef(false);
  const captureLockRef = useRef(false);
  const capturedRollsRef = useRef<string[]>(capturedRollNumbers || []);
  capturedRollsRef.current = capturedRollNumbers || [];
  /** Baseline frame after a successful capture — used to detect sheet swap. */
  const baselineFpRef = useRef<FrameFingerprint | null>(null);
  const emptyStreakRef = useRef(0);
  const changeStreakRef = useRef(0);
  /** Until this timestamp, auto-capture is suppressed (manual Scan still works). */
  const cooldownUntilRef = useRef(0);

  useEffect(() => {
    if (debugModeProp != null) setDebugEnabled(debugModeProp);
  }, [debugModeProp]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const resetForNextSheet = (opts?: { cooldownMs?: number }) => {
    readySinceRef.current = null;
    captureLockRef.current = false;
    baselineFpRef.current = null;
    emptyStreakRef.current = 0;
    changeStreakRef.current = 0;
    cooldownUntilRef.current = Date.now() + (opts?.cooldownMs ?? 0);
    setErrorMessage(null);
    setLastRoll(null);
    setLastStudentFound(null);
    setStatusKey('searching');
    setStatusMessage(opts?.cooldownMs ? 'Align the next sheet…' : null);
    setPipelineStages([]);
    setPipelineOverlay(null);
    setBlockingStage(null);
    setPhase('polling');
  };

  /**
   * After a successful capture: wait for empty frame OR a different sheet
   * (fingerprint change) OR teacher taps "Next sheet ready".
   * Baseline fingerprint is taken from the first poll frame in this phase
   * (same quality as later polls) so swap-in-place is detectable.
   */
  const enterAwaitingRemoval = () => {
    readySinceRef.current = null;
    emptyStreakRef.current = 0;
    changeStreakRef.current = 0;
    baselineFpRef.current = null;
    setPhase('awaitingRemoval');
  };

  /** Failed / duplicate / invalid — resume polling after a short cooldown. */
  const resumeWithCooldown = () => {
    resetForNextSheet({ cooldownMs: CAPTURE_COOLDOWN_MS });
  };

  useEffect(() => {
    if (!visible) return;
    cancelledRef.current = false;
    resetForNextSheet();
    return () => {
      cancelledRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const applyQuickCheckDiagnostics = (check: OmrQuickCheckResult) => {
    if (Array.isArray(check.stages)) setPipelineStages(check.stages);
    if (check.overlay) setPipelineOverlay(check.overlay);
    setBlockingStage(check.blockingStage ?? null);
    setStatusMessage(check.message?.trim() || null);

    if (debugEnabledRef.current) {
      const docReason = (check.diagnostics?.document as { reason?: string } | undefined)?.reason;
      const cornerReason = (check.diagnostics?.corners as { reason?: string } | undefined)?.reason;
      const missing = check.missingCorners || (check.diagnostics?.corners as { missing?: string[] } | undefined)?.missing;
      // eslint-disable-next-line no-console
      console.log(
        `[omr-debug] status=${check.status} msg=${check.message || '-'} blocking=${check.blockingStage || '-'} ` +
          `doc=${docReason || '-'} corners=${cornerReason || '-'} missing=${(missing || []).join(',') || '-'}`,
      );
      for (const s of check.stages || []) {
        // eslint-disable-next-line no-console
        console.log(`  [${s.pass ? 'PASS' : 'FAIL'}] ${s.label}: ${s.detail || ''}`);
      }
    }
  };

  const runFullScan = async (uri: string) => {
    setPhase('scanning');
    let result: OmrScanResult;
    try {
      result = await scanFn(uri);
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message : 'Could not read this sheet' };
    }
    if (cancelledRef.current) return;

    if (!result.ok) {
      setErrorMessage(result.error || 'Could not read this sheet');
      setPhase('failed');
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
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
        setErrorMessage(
          result.error ||
            'Roll number not clear. Fill roll bubbles left-to-right (short rolls OK — leave unused columns blank).',
        );
        setPhase('failed');
        setTimeout(() => {
          if (!cancelledRef.current) resumeWithCooldown();
        }, RESUME_DELAY_MS);
        return;
      }
      setLastRoll(roll || null);
      setLastStudentFound(result.studentFound ?? null);
      setErrorMessage('Roll unclear — sheet saved; type the roll number below.');
      setPhase('invalid');
      onScanned(result, uri);
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
      return;
    }
    if (
      typeof result.scanConfidence === 'number' &&
      result.scanConfidence < 0.45 &&
      !hasAnswers
    ) {
      setErrorMessage(
        result.error ||
          'Scan confidence too low. Retake with better lighting, focus, and the sheet fully in frame.',
      );
      setPhase('failed');
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
      return;
    }
    if (capturedRollsRef.current.includes(roll)) {
      setLastRoll(roll);
      setPhase('duplicate');
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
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
      setErrorMessage(validationError);
      setPhase('invalid');
      // Still keep the sheet — teacher can review program/test mismatches —
      // but roll-number failures never reach here.
      onScanned(result, uri);
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
      return;
    }

    // ✓ Successfully Captured → wait for next sheet (change / empty / button).
    setPhase('success');
    onScanned(result, uri);
    setTimeout(() => {
      if (!cancelledRef.current) enterAwaitingRemoval();
    }, RESUME_DELAY_MS);
  };

  const pollTick = async () => {
    if (pollingRef.current || cancelledRef.current || captureLockRef.current) return;
    const startingPhase = phaseRef.current;
    if (startingPhase !== 'polling' && startingPhase !== 'awaitingRemoval') return;
    if (!cameraRef.current) return;
    pollingRef.current = true;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.25,
        shutterSound: false,
        skipProcessing: true,
      });
      if (cancelledRef.current || phaseRef.current !== startingPhase) return;
      if (!photo?.uri) return;

      const check = await quickCheckFn(photo.uri);
      if (cancelledRef.current || phaseRef.current !== startingPhase) return;

      applyQuickCheckDiagnostics(check);
      const status = check.status || 'searching';

      if (startingPhase === 'awaitingRemoval') {
        // First poll after success: lock baseline at poll quality.
        if (!baselineFpRef.current) {
          baselineFpRef.current = await computeFrameFingerprint(photo.uri);
          emptyStreakRef.current = 0;
          changeStreakRef.current = 0;
          return;
        }

        if (!check.sheetDetected) {
          emptyStreakRef.current += 1;
        } else {
          emptyStreakRef.current = 0;
        }

        let changed = false;
        if (check.sheetDetected) {
          const fp = await computeFrameFingerprint(photo.uri);
          if (fp && fingerprintDistance(baselineFpRef.current, fp) >= SHEET_CHANGE_DISTANCE) {
            changeStreakRef.current += 1;
            changed = changeStreakRef.current >= EXIT_STREAK_NEEDED;
          } else {
            changeStreakRef.current = 0;
          }
        }

        if (emptyStreakRef.current >= EXIT_STREAK_NEEDED || changed) {
          resetForNextSheet({ cooldownMs: CAPTURE_COOLDOWN_MS });
        }
        return;
      }

      setStatusKey(status);

      const inCooldown = Date.now() < cooldownUntilRef.current;
      if (inCooldown) {
        readySinceRef.current = null;
        return;
      }

      if (status === 'ready') {
        const now = Date.now();
        if (readySinceRef.current == null) readySinceRef.current = now;
        const heldMs = now - readySinceRef.current;
        if (heldMs >= STABILITY_MS && !captureLockRef.current) {
          readySinceRef.current = null;
          await captureAndScan();
        }
      } else {
        readySinceRef.current = null;
      }
    } catch {
      // Transient camera/network hiccup — next poll tick just tries again.
    } finally {
      pollingRef.current = false;
    }
  };

  const captureAndScan = async () => {
    if (!cameraRef.current) {
      captureLockRef.current = false;
      return;
    }
    if (phaseRef.current !== 'polling' || captureLockRef.current) {
      return;
    }
    captureLockRef.current = true;
    readySinceRef.current = null;
    // Manual scan clears cooldown so the teacher isn't blocked.
    cooldownUntilRef.current = 0;
    setPhase('capturing');
    try {
      const finalPhoto = await cameraRef.current.takePictureAsync({
        quality: 0.92,
        shutterSound: false,
      });
      if (cancelledRef.current) return;
      if (!finalPhoto?.uri) {
        setErrorMessage('Could not capture photo');
        setPhase('failed');
        setTimeout(() => {
          if (!cancelledRef.current) resumeWithCooldown();
        }, RESUME_DELAY_MS);
        return;
      }
      await runFullScan(finalPhoto.uri);
    } catch {
      setErrorMessage('Capture failed — try again');
      setPhase('failed');
      setTimeout(() => {
        if (!cancelledRef.current) resumeWithCooldown();
      }, RESUME_DELAY_MS);
    } finally {
      captureLockRef.current = false;
    }
  };

  useEffect(() => {
    if (!visible || !permission?.granted) return undefined;
    const interval = setInterval(() => {
      void pollTick();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, permission?.granted]);

  const frameStyle = useMemo(() => ({ aspectRatio: FRAME_ASPECT }), []);

  const tone = statusTone(phase, statusKey);
  const frameReady = statusKey === 'ready' || phase === 'capturing' || phase === 'scanning';
  const inCaptureCooldown = Date.now() < cooldownUntilRef.current;

  const liveMessage =
    phase === 'capturing'
      ? 'Capturing…'
      : phase === 'scanning'
        ? 'Reading answers…'
        : phase === 'success'
          ? 'Sheet saved — place the next sheet (or tap Next)'
          : phase === 'awaitingRemoval'
            ? 'Waiting for a different sheet…'
            : inCaptureCooldown
              ? 'Align next sheet…'
              : readySinceRef.current != null && statusKey === 'ready'
                ? 'Hold still… capturing soon'
                : friendlyStatusMessage(statusMessage) ||
                  STATUS_MESSAGES[statusKey] ||
                  'Looking for the answer sheet…';

  const apiHostLabel = useMemo(() => {
    try {
      return new URL(API_BASE_URL).host;
    } catch {
      return API_BASE_URL;
    }
  }, []);

  const onPreviewLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width && height && (width !== previewSize.width || height !== previewSize.height)) {
      setPreviewSize({ width, height });
    }
  };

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
      <View style={styles.root} onLayout={onPreviewLayout}>
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          animateShutter={false}
          autofocus="on"
        />

        <LinearGradient
          colors={['rgba(5,10,20,0.72)', 'transparent', 'transparent', 'rgba(5,10,20,0.78)']}
          locations={[0, 0.22, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {previewSize.width > 0 ? (
          <OmrEdgeOverlay
            width={previewSize.width}
            height={previewSize.height}
            overlay={pipelineOverlay}
            ready={statusKey === 'ready' || phase === 'capturing' || phase === 'scanning'}
          />
        ) : null}

        {debugEnabled && previewSize.width > 0 ? (
          <OmrDebugOverlay
            width={previewSize.width}
            height={previewSize.height}
            stages={pipelineStages}
            overlay={pipelineOverlay}
            blockingStage={blockingStage}
            status={statusKey}
            message={statusMessage}
          />
        ) : null}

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
              accessibilityLabel="Toggle OMR debug overlay"
            >
              <Ionicons name="bug-outline" size={18} color={debugEnabled ? '#0B1220' : '#fff'} />
            </Pressable>
          </View>

          <View style={styles.guideWrap} pointerEvents="none">
            <Text style={styles.guideInstruction}>
              {phase === 'awaitingRemoval'
                ? 'Place the next sheet (or tap Next)'
                : statusKey === 'ready'
                  ? 'Hold still — auto capture'
                  : 'Align the sheet inside the guides'}
            </Text>
            <View style={[styles.guideFrame, frameStyle, frameReady && styles.guideFrameReady]}>
              <View style={[styles.corner, styles.cornerTL, frameReady && styles.cornerReady]} />
              <View style={[styles.corner, styles.cornerTR, frameReady && styles.cornerReady]} />
              <View style={[styles.corner, styles.cornerBL, frameReady && styles.cornerReady]} />
              <View style={[styles.corner, styles.cornerBR, frameReady && styles.cornerReady]} />
            </View>
          </View>

          {(phase === 'failed' || phase === 'invalid') && errorMessage ? (
            <View style={[styles.banner, styles.bannerDanger]}>
              <Ionicons name="alert-circle" size={18} color="#fff" />
              <View style={styles.bannerTextWrap}>
                <Text style={styles.bannerText}>{friendlyStatusMessage(errorMessage) || errorMessage}</Text>
                {phase === 'invalid' ? (
                  <Text style={styles.bannerSub}>Saved for review — fix before submit.</Text>
                ) : (
                  <Text style={styles.bannerSub}>Retry when ready — or tap Scan.</Text>
                )}
              </View>
            </View>
          ) : phase === 'polling' && statusKey === 'error' && statusMessage ? (
            <View style={[styles.banner, styles.bannerDanger]}>
              <Ionicons name="cloud-offline-outline" size={18} color="#fff" />
              <View style={styles.bannerTextWrap}>
                <Text style={styles.bannerText}>
                  {friendlyStatusMessage(statusMessage) || statusMessage}
                </Text>
                {typeof __DEV__ !== 'undefined' && __DEV__ ? (
                  <Text style={styles.bannerSub}>{apiHostLabel}</Text>
                ) : null}
              </View>
            </View>
          ) : phase === 'duplicate' ? (
            <View style={[styles.banner, styles.bannerWarn]}>
              <Ionicons name="copy-outline" size={18} color="#fff" />
              <Text style={styles.bannerText}>
                Already scanned{lastRoll ? ` · Roll ${lastRoll}` : ''}
              </Text>
            </View>
          ) : phase === 'success' || phase === 'awaitingRemoval' ? (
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
              <View style={styles.bannerTextWrap}>
                <Text style={styles.bannerText}>
                  {phase === 'success' ? 'Captured' : 'Ready for next'}
                  {lastRoll ? ` · Roll ${lastRoll}` : ''}
                  {lastStudentFound === false ? ' · student not found' : ''}
                </Text>
                <Text style={styles.bannerSub}>
                  Place the next sheet, or tap Next sheet ready
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.footer}>
            <View
              style={[
                styles.statusPill,
                tone === 'ready' && styles.statusPillReady,
                tone === 'success' && styles.statusPillSuccess,
                tone === 'warn' && styles.statusPillWarn,
                tone === 'danger' && styles.statusPillDanger,
              ]}
            >
              {phase === 'capturing' || phase === 'scanning' || statusKey === 'searching' ? (
                <ActivityIndicator color="#fff" size="small" style={{ marginRight: 10 }} />
              ) : (
                <View
                  style={[
                    styles.statusDot,
                    tone === 'ready' && styles.statusDotReady,
                    tone === 'danger' && styles.statusDotDanger,
                    tone === 'warn' && styles.statusDotWarn,
                    tone === 'success' && styles.statusDotSuccess,
                  ]}
                />
              )}
              <Text style={styles.statusText}>{liveMessage}</Text>
            </View>

            {phase === 'awaitingRemoval' ? (
              <Pressable
                style={styles.captureBtn}
                onPress={() => resetForNextSheet({ cooldownMs: CAPTURE_COOLDOWN_MS })}
                accessibilityLabel="Next sheet ready"
              >
                <Ionicons name="arrow-forward-circle-outline" size={22} color="#0B1220" />
                <Text style={styles.captureBtnText}>Next sheet ready</Text>
              </Pressable>
            ) : null}

            {phase === 'polling' ? (
              <Pressable
                style={[
                  styles.captureBtn,
                  statusKey !== 'ready' && styles.captureBtnMuted,
                  statusKey === 'error' && styles.captureBtnDisabled,
                ]}
                disabled={statusKey === 'error'}
                onPress={() => void captureAndScan()}
                accessibilityLabel="Scan OMR sheet"
              >
                <Ionicons name="scan-outline" size={22} color="#0B1220" />
                <Text style={styles.captureBtnText}>
                  {statusKey === 'ready' ? 'Scan sheet' : 'Scan anyway'}
                </Text>
              </Pressable>
            ) : null}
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
  guideWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 16,
  },
  guideInstruction: {
    color: 'rgba(248,250,252,0.92)',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  guideFrame: {
    width: '88%',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  guideFrameReady: {
    borderColor: 'rgba(52,211,153,0.55)',
    backgroundColor: 'rgba(16,185,129,0.06)',
  },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: '#E2E8F0',
  },
  cornerReady: { borderColor: '#34D399' },
  cornerTL: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 },
  cornerTR: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 },
  cornerBL: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 },
  cornerBR: {
    bottom: -2,
    right: -2,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 14,
  },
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
  bannerText: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 18 },
  bannerSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '500' },
  footer: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 14,
  },
  captureBtn: {
    minWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 16,
  },
  captureBtnMuted: {
    backgroundColor: 'rgba(226,232,240,0.82)',
  },
  captureBtnDisabled: {
    opacity: 0.45,
  },
  captureBtnText: {
    color: '#0B1220',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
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
  statusPillReady: {
    backgroundColor: 'rgba(6,78,59,0.88)',
    borderColor: 'rgba(52,211,153,0.45)',
  },
  statusPillSuccess: {
    backgroundColor: 'rgba(6,95,70,0.92)',
    borderColor: 'rgba(52,211,153,0.5)',
  },
  statusPillWarn: {
    backgroundColor: 'rgba(120,80,10,0.9)',
    borderColor: 'rgba(251,191,36,0.4)',
  },
  statusPillDanger: {
    backgroundColor: 'rgba(127,29,29,0.92)',
    borderColor: 'rgba(252,165,165,0.35)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.55)',
    marginRight: 10,
  },
  statusDotReady: { backgroundColor: '#34D399' },
  statusDotSuccess: { backgroundColor: '#6EE7B7' },
  statusDotWarn: { backgroundColor: '#FBBF24' },
  statusDotDanger: { backgroundColor: '#FCA5A5' },
  statusText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'left',
    lineHeight: 18,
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
