import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { CAMERA_ZOOM, LowResolutionCaptureError, useCameraEngine } from './CameraEngine';
import { useLiveDetectionLoop } from './useLiveDetectionLoop';
import { isDocumentTooSmall, useAutoCaptureEngine } from './AutoCaptureEngine';
import { liveMessage, MOVE_CLOSER_TEXT } from './QualityValidator';
import { CaptureOverlay } from './CaptureOverlay';
import { CorrectedSheetPreview } from './CorrectedSheetPreview';
import { ManualCornerEditor } from './ManualCornerEditor';
import { PermissionGate } from './PermissionGate';
import { ScannerBanners } from './ScannerBanners';
import { ScannerFooter } from './ScannerFooter';
import { useAutoResume, useScannerState } from './ScannerStateMachine';
import { useSheetProcessing } from './useSheetProcessing';
import { UnsureAnswersModal } from './UnsureAnswersModal';
import { RollConflictModal, type RollConflictDecision } from './RollConflictModal';
import {
  applyTeacherMarks,
  getUnsureQuestionNumbers,
  type OmrOption,
} from './unsureQuestions';
import type { Quad } from './useCornerDrag';

type Props = {
  visible: boolean;
  title?: string;
  onClose: () => void;
  assessmentId?: string;
  onScanned: (result: OmrScanResult, uri: string) => void;
  capturedRollNumbers?: string[];
  existingScannedRolls?: string[];
};

type UnsureReview = {
  result: OmrScanResult;
  questions: number[];
  resolve: (next: OmrScanResult) => void;
};

type RollConflictReview = {
  roll: string;
  alreadyOnServer: boolean;
  resolve: (decision: RollConflictDecision) => void;
};

/**
 * Composition root: wires CameraEngine (device), the live detection loop +
 * AutoCaptureEngine (when to fire), OmrProcessor (the server pipeline, via
 * useSheetProcessing), and ScannerStateMachine (phase/result
 * classification) into the capture UI. Owns no image-processing logic.
 */
export function OmrDocumentScanner({
  visible,
  title,
  onClose,
  assessmentId,
  onScanned,
  capturedRollNumbers,
  existingScannedRolls,
}: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const camera = useCameraEngine(cameraRef);
  const autoCapture = useAutoCaptureEngine();
  const [state, dispatch] = useScannerState();
  useAutoResume(state.phase, dispatch);

  const cancelledRef = useRef(false);
  const shutterLockRef = useRef(false);
  const [unsureReview, setUnsureReview] = useState<UnsureReview | null>(null);
  const [rollConflict, setRollConflict] = useState<RollConflictReview | null>(null);

  useEffect(() => {
    cancelledRef.current = !visible;
    if (visible) shutterLockRef.current = false;
    return () => {
      cancelledRef.current = true;
    };
  }, [visible]);

  const reviewUnsure = useCallback((result: OmrScanResult) => {
    const questions = getUnsureQuestionNumbers(result);
    if (!questions.length) return Promise.resolve(result);
    return new Promise<OmrScanResult>((resolve) => {
      setUnsureReview({ result, questions, resolve });
    });
  }, []);

  const finishUnsure = useCallback((next: OmrScanResult) => {
    const pending = unsureReview;
    setUnsureReview(null);
    pending?.resolve(next);
  }, [unsureReview]);

  const reviewRollConflict = useCallback((roll: string, alreadyOnServer: boolean) => {
    return new Promise<RollConflictDecision>((resolve) => {
      setRollConflict({ roll, alreadyOnServer, resolve });
    });
  }, []);

  const finishRollConflict = useCallback((decision: RollConflictDecision) => {
    const pending = rollConflict;
    setRollConflict(null);
    pending?.resolve(decision);
  }, [rollConflict]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (rollConflict) {
        finishRollConflict('discard');
        return true;
      }
      if (unsureReview) {
        finishUnsure(unsureReview.result);
        return true;
      }
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, unsureReview, rollConflict, finishUnsure, finishRollConflict, onClose]);

  const { runCapture, confirmCorrection } = useSheetProcessing({
    assessmentId,
    capturedRollNumbers,
    existingScannedRolls,
    onScanned,
    dispatch,
    isCancelled: () => cancelledRef.current,
    reviewUnsure,
    reviewRollConflict,
  });

  const detectionEnabled =
    visible && state.phase === 'idle' && Boolean(permission?.granted) && !unsureReview;
  const { tick, stop: stopDetection } = useLiveDetectionLoop({ enabled: detectionEnabled, camera });

  const captureAndProcess = useCallback(async () => {
    if (shutterLockRef.current || state.phase !== 'idle' || unsureReview) return;
    shutterLockRef.current = true;
    stopDetection();
    autoCapture.reset();
    try {
      const photo = await camera.captureOmrStill();
      if (cancelledRef.current) return;
      if (!photo?.uri) {
        dispatch({ type: 'FAILED', uri: null, message: 'Capture failed — tap shutter again' });
        return;
      }
      dispatch({ type: 'CAPTURED', uri: photo.uri });
      await runCapture(photo.uri);
    } catch (e) {
      if (!cancelledRef.current) {
        const message = e instanceof LowResolutionCaptureError ? e.message : 'Capture failed — tap again';
        dispatch({ type: 'FAILED', uri: null, message });
      }
    } finally {
      shutterLockRef.current = false;
    }
  }, [autoCapture, camera, dispatch, runCapture, state.phase, stopDetection, unsureReview]);

  useEffect(() => {
    if (!detectionEnabled) autoCapture.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detectionEnabled]);

  const openManualAdjust = () =>
    dispatch({
      type: 'OPEN_MANUAL_ADJUST',
      seed: {
        quad: tick?.overlay?.documentQuad ?? null,
        imageWidth: tick?.overlay?.imageWidth,
        imageHeight: tick?.overlay?.imageHeight,
      },
    });
  const confirmManualAdjust = (quad: Quad) => {
    if (!state.photoUri) return;
    dispatch({ type: 'CAPTURED', uri: state.photoUri });
    void runCapture(state.photoUri, quad);
  };

  const busy = state.phase === 'processing' && !unsureReview;
  const manualAdjusting = state.phase === 'manual-adjust';
  const showingCorrection = state.phase === 'confirm-correction' && Boolean(state.pendingCorrection);
  const tooSmall = isDocumentTooSmall(tick?.fillFraction ?? null);
  const liveText = tick ? (tooSmall ? MOVE_CLOSER_TEXT : liveMessage(tick.status)) : null;
  const statusText = busy
    ? 'Reading your sheet…'
    : liveText ||
      (state.capturedCount > 0
        ? `${state.capturedCount} sheet${state.capturedCount === 1 ? '' : 's'} captured — tap for the next`
        : 'Fill the frame · hold steady · tap shutter');

  let body = null;
  if (!permission) {
    body = (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color="#fff" />
        <Text style={{ color: '#F8FAFC', marginTop: 12, fontWeight: '700' }}>Opening camera…</Text>
      </View>
    );
  } else if (!permission.granted) {
    body = <PermissionGate onRequest={() => void requestPermission()} onCancel={onClose} />;
  } else {
    body = (
      <View style={styles.root}>
        {/* Keep camera mounted for fast retake, but hide it once a still is on
            screen — otherwise landscape photos letterbox and the live preview
            bleeds through as fake “tiled” stripes. */}
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          mode="picture"
          animateShutter={false}
          autofocus="on"
          zoom={CAMERA_ZOOM}
          selectedLens={camera.selectedLens}
          pictureSize={camera.pictureSize}
          onAvailableLensesChanged={(ev) => camera.onAvailableLensesChanged(ev?.lenses || [])}
          onCameraReady={() => void camera.onCameraReady()}
        />
        {state.photoUri || showingCorrection || manualAdjusting ? (
          <View style={[StyleSheet.absoluteFill, styles.stillCover]} pointerEvents="none" />
        ) : null}

        {state.phase === 'idle' && tick ? (
          <CaptureOverlay
            overlay={tick.overlay}
            allCornersFound={Boolean(tick.allCornersFound)}
            confidence={tick.confidence}
          />
        ) : null}

        {state.photoUri && !manualAdjusting && !showingCorrection ? (
          <Image
            key={state.photoUri}
            source={{ uri: state.photoUri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}

        {busy ? (
          <View style={styles.busyCover} pointerEvents="none">
            <View style={styles.busyCard}>
              <ActivityIndicator color="#fff" size="large" />
              <Text style={styles.busyCardText}>Reading your sheet…</Text>
              <Text style={styles.busyCardSub}>Usually takes about 2–3 seconds</Text>
            </View>
          </View>
        ) : null}

        {manualAdjusting && state.photoUri ? (
          <ManualCornerEditor
            photoUri={state.photoUri}
            seedFrom={state.manualSeed?.quad}
            imageWidth={state.manualSeed?.imageWidth}
            imageHeight={state.manualSeed?.imageHeight}
            onConfirm={confirmManualAdjust}
            onCancel={() => dispatch({ type: 'CANCEL_MANUAL_ADJUST' })}
          />
        ) : null}

        {showingCorrection && state.pendingCorrection ? (
          <CorrectedSheetPreview
            previewUri={state.pendingCorrection.previewUri}
            onRetake={() => dispatch({ type: 'RETAKE' })}
            onScanSheet={() => {
              if (state.pendingCorrection) void confirmCorrection(state.pendingCorrection);
            }}
          />
        ) : null}

        <LinearGradient
          colors={['rgba(5,10,20,0.72)', 'transparent', 'transparent', 'rgba(5,10,20,0.78)']}
          locations={[0, 0.22, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {!manualAdjusting && !showingCorrection ? (
          <SafeAreaView style={StyleSheet.absoluteFill} edges={['bottom']} pointerEvents="box-none">
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
              <Pressable
                style={[styles.closeBtn, (busy || Boolean(unsureReview)) && styles.closeBtnDisabled]}
                onPress={() => {
                  if (busy || unsureReview) return;
                  onClose();
                }}
                accessibilityLabel="Close camera"
              >
                <Ionicons name="close" size={22} color="#fff" />
              </Pressable>
              <View style={styles.headerText}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {title || 'OMR Scanner'}
                </Text>
              </View>
            </View>

            <View style={styles.spacer} pointerEvents="none" />
            <ScannerBanners banner={state.banner} />

            <View style={styles.footer}>
              <ScannerFooter
                needsRetake={state.phase === 'failed'}
                showShutter={state.phase === 'idle' && !unsureReview}
                busy={busy}
                statusText={statusText}
                onShutter={() => void captureAndProcess()}
                onRetake={() => dispatch({ type: 'RETAKE' })}
                onAdjustCorners={openManualAdjust}
              />
            </View>
          </SafeAreaView>
        ) : null}

        <UnsureAnswersModal
          visible={Boolean(unsureReview)}
          result={unsureReview?.result || null}
          questions={unsureReview?.questions || []}
          onSkip={() => {
            if (!unsureReview) return;
            finishUnsure(unsureReview.result);
          }}
          onSave={(marks: Record<number, OmrOption[]>) => {
            if (!unsureReview) return;
            finishUnsure(applyTeacherMarks(unsureReview.result, marks));
          }}
        />

        <RollConflictModal
          visible={Boolean(rollConflict)}
          roll={rollConflict?.roll || ''}
          alreadyOnServer={Boolean(rollConflict?.alreadyOnServer)}
          onDiscard={() => finishRollConflict('discard')}
          onSaveRoll={(next) => finishRollConflict({ roll: next })}
        />
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (state.phase === 'processing' || state.phase === 'confirm-correction' || unsureReview) return;
        onClose();
      }}
      statusBarTranslucent
    >
      {body}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050A14' },
  stillCover: { backgroundColor: '#050A14' },
  busyCover: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#050A14',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  busyCard: { alignItems: 'center', gap: 10 },
  busyCardText: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  busyCardSub: { color: 'rgba(248,250,252,0.65)', fontSize: 12, fontWeight: '500' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
    zIndex: 20,
  },
  closeBtnDisabled: { opacity: 0.35 },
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
  headerText: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: 'rgba(8,14,28,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  headerTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700', letterSpacing: 0.2 },
  spacer: { flex: 1 },
  footer: { alignItems: 'center', paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
});
