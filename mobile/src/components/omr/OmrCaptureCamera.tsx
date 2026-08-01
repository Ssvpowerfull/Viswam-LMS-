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
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  OmrQuickCheckOverlay,
  OmrQuickCheckResult,
  OmrQuickCheckStage,
  OmrScanResult,
} from '@/src/lib/omr-api';
import { OmrDebugOverlay } from './OmrDebugOverlay';

/** A4-portrait-ish guide frame so the sheet (and its 4 corner registration
 * squares) lands roughly where the scanner expects them. */
const FRAME_ASPECT = 0.72;

/** No capture button — the camera polls itself roughly once a second and
 * auto-fires the real scan once detection is stable. */
const POLL_INTERVAL_MS = 1100;
/** Consecutive "ready" polls required before auto-capturing (~1s of hold). */
const STABLE_TICKS_REQUIRED = 2;
/** How long the success/duplicate/error banner stays up before the next
 * sheet's polling loop resumes (batch scanning). */
const RESUME_DELAY_MS = 1600;

/** Debug overlay on by default in __DEV__ so stuck "Searching..." always
 * exposes which pipeline stage is failing. Toggle from the camera header. */
const DEFAULT_DEBUG = typeof __DEV__ !== 'undefined' ? __DEV__ : true;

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
  searching: 'Searching for OMR Sheet...',
  'no-corners': 'Unable to detect OMR sheet.',
  partial: 'Move the sheet completely inside the frame.',
  dark: 'Increase lighting.',
  glare: 'Reduce glare.',
  blurry: 'Image is blurry. Please hold the sheet steady.',
  ready: 'OMR Sheet Detected',
  error: 'Checking...',
};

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
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [phase, setPhase] = useState<Phase>('polling');
  const [statusKey, setStatusKey] = useState<string>('searching');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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
  const stableTicksRef = useRef(0);
  const pollingRef = useRef(false);
  const cancelledRef = useRef(false);
  const capturedRollsRef = useRef<string[]>(capturedRollNumbers || []);
  capturedRollsRef.current = capturedRollNumbers || [];

  useEffect(() => {
    if (debugModeProp != null) setDebugEnabled(debugModeProp);
  }, [debugModeProp]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const resetForNextSheet = () => {
    stableTicksRef.current = 0;
    setErrorMessage(null);
    setLastRoll(null);
    setLastStudentFound(null);
    setStatusKey('searching');
    setPipelineStages([]);
    setPipelineOverlay(null);
    setBlockingStage(null);
    setPhase('polling');
  };

  /** After any capture attempt (success, duplicate, invalid, or failed) —
   * don't just wait a fixed delay and re-arm. The same still-in-frame sheet
   * would immediately re-trigger and get captured again as a "new" sheet.
   * Instead wait until a poll tick reports no sheet in frame at all, i.e.
   * the teacher has actually swapped it out, before arming for the next one. */
  const enterAwaitingRemoval = () => {
    stableTicksRef.current = 0;
    setPhase('awaitingRemoval');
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

    if (debugEnabledRef.current) {
      const docReason = (check.diagnostics?.document as { reason?: string } | undefined)?.reason;
      const cornerReason = (check.diagnostics?.corners as { reason?: string } | undefined)?.reason;
      const missing = check.missingCorners || (check.diagnostics?.corners as { missing?: string[] } | undefined)?.missing;
      // eslint-disable-next-line no-console
      console.log(
        `[omr-debug] status=${check.status} blocking=${check.blockingStage || '-'} ` +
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
        if (!cancelledRef.current) enterAwaitingRemoval();
      }, RESUME_DELAY_MS);
      return;
    }

    const roll = result.rollNumber?.trim();

    // Reject incomplete / low-confidence roll numbers — no manual-correction path.
    // Sequential validation after that: Student -> Program -> Test Name.
    let validationError: string | null = null;
    if (!result.rollNumberComplete || !roll) {
      setErrorMessage(
        result.error || 'Roll number not clear. Retake with all roll-number bubbles clearly filled.',
      );
      setPhase('failed');
      setTimeout(() => {
        if (!cancelledRef.current) enterAwaitingRemoval();
      }, RESUME_DELAY_MS);
      return;
    }
    if (
      typeof result.scanConfidence === 'number' &&
      result.scanConfidence < 0.45
    ) {
      setErrorMessage(
        result.error ||
          'Scan confidence too low. Retake with better lighting, focus, and the sheet fully in frame.',
      );
      setPhase('failed');
      setTimeout(() => {
        if (!cancelledRef.current) enterAwaitingRemoval();
      }, RESUME_DELAY_MS);
      return;
    }
    if (capturedRollsRef.current.includes(roll)) {
      setLastRoll(roll);
      setPhase('duplicate');
      setTimeout(() => {
        if (!cancelledRef.current) enterAwaitingRemoval();
      }, RESUME_DELAY_MS);
      return;
    }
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
        if (!cancelledRef.current) enterAwaitingRemoval();
      }, RESUME_DELAY_MS);
      return;
    }

    // ✓ Successfully Captured → process/upload into the batch → ask to remove.
    setPhase('success');
    onScanned(result, uri);
    setTimeout(() => {
      if (!cancelledRef.current) enterAwaitingRemoval();
    }, RESUME_DELAY_MS);
  };

  const pollTick = async () => {
    if (pollingRef.current || cancelledRef.current) return;
    const startingPhase = phaseRef.current;
    if (startingPhase !== 'polling' && startingPhase !== 'awaitingRemoval') return;
    if (!cameraRef.current) return;
    pollingRef.current = true;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.4 });
      if (cancelledRef.current || phaseRef.current !== startingPhase) return;
      if (!photo?.uri) return;

      const check = await quickCheckFn(photo.uri);
      if (cancelledRef.current || phaseRef.current !== startingPhase) return;

      applyQuickCheckDiagnostics(check);
      const status = check.status || 'searching';

      if (startingPhase === 'awaitingRemoval') {
        // Stay parked until the sheet is actually gone — otherwise the same
        // still-in-frame sheet would just get captured again immediately.
        // "searching" = no document; also treat explicit no-sheet statuses.
        if (status === 'searching' && !check.sheetDetected) {
          resetForNextSheet();
        }
        return;
      }

      setStatusKey(status);

      if (status === 'ready') {
        stableTicksRef.current += 1;
        if (stableTicksRef.current >= STABLE_TICKS_REQUIRED) {
          stableTicksRef.current = 0;
          setPhase('capturing');
          const finalPhoto = await cameraRef.current.takePictureAsync({ quality: 0.85 });
          if (cancelledRef.current) return;
          if (!finalPhoto?.uri) {
            setErrorMessage('Could not capture photo');
            setPhase('failed');
            setTimeout(() => {
              if (!cancelledRef.current) enterAwaitingRemoval();
            }, RESUME_DELAY_MS);
            return;
          }
          await runFullScan(finalPhoto.uri);
        }
      } else {
        stableTicksRef.current = 0;
      }
    } catch {
      // Transient camera/network hiccup — next poll tick just tries again.
    } finally {
      pollingRef.current = false;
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

  const liveMessage =
    phase === 'capturing'
      ? 'Capturing...'
      : phase === 'scanning'
        ? 'Reading sheet...'
        : phase === 'success'
          ? '✓ Successfully Captured'
          : phase === 'awaitingRemoval'
            ? 'Please remove the OMR sheet'
            : stableTicksRef.current > 0 && statusKey === 'ready'
              ? 'Hold Still...'
              : blockingStage && statusKey === 'searching'
                ? `Searching… blocked: ${blockingStage.replace(/_/g, ' ')}`
                : STATUS_MESSAGES[statusKey] || 'Searching for OMR Sheet...';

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
          <Ionicons name="camera-outline" size={40} color="#fff" />
          <Text style={styles.permissionText}>Camera access is needed to scan OMR sheets.</Text>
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
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

        {debugEnabled && previewSize.width > 0 ? (
          <OmrDebugOverlay
            width={previewSize.width}
            height={previewSize.height}
            stages={pipelineStages}
            overlay={pipelineOverlay}
            blockingStage={blockingStage}
            status={statusKey}
          />
        ) : null}

        <SafeAreaView style={StyleSheet.absoluteFill} edges={['top', 'bottom']} pointerEvents="box-none">
          <View style={styles.header}>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close camera">
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
            {title ? (
              <View style={styles.headerText}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {title}
                </Text>
              </View>
            ) : null}
            <Pressable
              style={[styles.closeBtn, debugEnabled && styles.debugBtnActive]}
              onPress={() => setDebugEnabled((v) => !v)}
              accessibilityLabel="Toggle OMR debug overlay"
            >
              <Ionicons name="bug-outline" size={20} color={debugEnabled ? '#0B1220' : '#fff'} />
            </Pressable>
          </View>

          <View style={styles.guideWrap} pointerEvents="none">
            {phase === 'polling' ? (
              <Text style={styles.guideInstruction}>Place the OMR sheet inside the frame</Text>
            ) : null}
            <View style={[styles.guideFrame, frameStyle]}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
          </View>

          {(phase === 'failed' || phase === 'invalid') && errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMessage}</Text>
              {phase === 'invalid' ? (
                <Text style={styles.successSub}>Added to the list — fix and review before submitting.</Text>
              ) : null}
            </View>
          ) : phase === 'duplicate' ? (
            <View style={styles.warnBanner}>
              <Text style={styles.errorText}>
                Duplicate scan — Roll {lastRoll || ''} already captured this batch.
              </Text>
            </View>
          ) : phase === 'success' ? (
            <View style={lastStudentFound === false ? styles.warnBanner : styles.successBanner}>
              <Text style={styles.errorText}>
                {lastStudentFound === false ? '⚠' : '✓'} Successfully Captured
                {lastRoll ? ` — Roll ${lastRoll}` : ''}
                {lastStudentFound === false ? ' (Student not found)' : ''}
              </Text>
              <Text style={styles.successSub}>Please remove the OMR sheet</Text>
            </View>
          ) : null}

          <View style={styles.footer}>
            <View style={styles.statusPill}>
              {phase === 'capturing' || phase === 'scanning' ? (
                <ActivityIndicator color="#fff" size="small" style={{ marginRight: 8 }} />
              ) : null}
              <Text style={styles.statusText}>{liveMessage}</Text>
            </View>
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
  root: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  debugBtnActive: {
    backgroundColor: '#F5C242',
  },
  headerText: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  guideWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 14,
  },
  guideInstruction: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  guideFrame: {
    width: '92%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: 8,
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#F5C242',
  },
  cornerTL: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 8 },
  cornerTR: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 8 },
  cornerBL: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 8 },
  errorBanner: {
    marginHorizontal: 24,
    marginBottom: 12,
    backgroundColor: 'rgba(179,38,30,0.92)',
    borderRadius: 12,
    padding: 14,
  },
  warnBanner: {
    marginHorizontal: 24,
    marginBottom: 12,
    backgroundColor: 'rgba(184,151,58,0.92)',
    borderRadius: 12,
    padding: 14,
  },
  successBanner: {
    marginHorizontal: 24,
    marginBottom: 12,
    backgroundColor: 'rgba(30,123,82,0.92)',
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  successSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, textAlign: 'center' },
  errorText: { color: '#fff', fontSize: 13, fontWeight: '600', textAlign: 'center', lineHeight: 19 },
  footer: {
    alignItems: 'center',
    paddingBottom: 22,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  statusText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 32,
  },
  permissionText: { color: '#fff', fontSize: 15, textAlign: 'center', lineHeight: 21 },
  permissionBtn: {
    backgroundColor: '#F5C242',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  permissionBtnText: { color: '#0B1220', fontWeight: '800', fontSize: 14 },
  permissionCancel: { paddingVertical: 10 },
  permissionCancelText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: '600' },
});
