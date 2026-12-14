import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { CAMERA_ZOOM, useCameraEngine } from './CameraEngine';
import { useBatchSession } from './useBatchSession';
import { useLiveDetectionLoop } from './useLiveDetectionLoop';
import { evaluateReadiness, isDocumentTooSmall, useAutoCaptureEngine } from './AutoCaptureEngine';
import { MOVE_CLOSER_TEXT, networkErrorMessage } from './QualityValidator';
import { CaptureOverlay, type CapturePhase } from './CaptureOverlay';
import { CorrectedSheetPreview } from './CorrectedSheetPreview';
import { ManualCornerEditor } from './ManualCornerEditor';
import { PermissionGate } from './PermissionGate';
import { ScannerBanners } from './ScannerBanners';
import { ScannerFooter } from './ScannerFooter';
import { useAutoResume, useScannerState } from './ScannerStateMachine';
import type { Quad } from './useCornerDrag';

export type OmrQueueJob = {
  captureId: string;
  uri: string;
  state: string;
  progress: number;
  stage: string;
  delivered?: boolean;
  discarded?: boolean;
  error?: string;
  sheetNumber: number;
  rollNumber?: string;
};

export type OmrQueueActions = {
  discardByUri: (uri: string) => void;
  forgetByUris: (uris: string[]) => void;
};

type Props = {
  visible: boolean;
  title?: string;
  onClose: () => void;
  assessmentId?: string;
  section?: string;
  onScanned: (result: OmrScanResult, uri: string) => void;
  capturedRollNumbers?: string[];
  existingScannedRolls?: string[];
  /** Live capture queue so the batch list can show Sheet N · Scanning · %. */
  onQueueChange?: (jobs: OmrQueueJob[]) => void;
  onBindQueueActions?: (actions: OmrQueueActions | null) => void;
};

/** Camera ownership and persistent batch processing are independent. Live
 * detection feeds the readiness/stability gate; saved captures enter the
 * durable journal and server queue. Review never changes camera state. */
export function OmrDocumentScanner({
  visible,
  title,
  onClose,
  assessmentId,
  section,
  onScanned,
  capturedRollNumbers,
  existingScannedRolls,
  onQueueChange,
  onBindQueueActions,
}: Props) {
  const { batch, capture: enqueueCapture, error: batchError } = useBatchSession(assessmentId, section);
  const [captureNotice, setCaptureNotice] = useState('');
  const [capturedAt, setCapturedAt] = useState(0);
  useEffect(() => {
    if (!capturedAt) return;
    const timer = setTimeout(() => setCapturedAt(0), 1500);
    return () => clearTimeout(timer);
  }, [capturedAt]);
  const committing = useRef(new Set<string>());
  const queueSig = batch?.jobs
    .map((job) => `${job.captureId}:${job.state}:${job.progress}:${job.stage}:${job.delivered ? 1 : 0}:${job.discarded ? 1 : 0}:${job.result ? 1 : 0}:${job.error || ''}`)
    .join('|') || '';
  useEffect(() => {
    if (!onQueueChange || !batch) {
      onQueueChange?.([]);
      return;
    }
    let sheetNumber = 0;
    onQueueChange(
      batch.jobs.map((job) => {
        if (!job.discarded) sheetNumber += 1;
        return {
          captureId: job.captureId,
          uri: job.uri,
          state: job.state,
          progress: Math.max(0, Math.min(100, Number(job.progress) || 0)),
          stage: job.stage || '',
          delivered: job.delivered,
          discarded: job.discarded,
          error: job.error,
          sheetNumber: job.discarded ? 0 : sheetNumber,
          rollNumber: job.result?.rollNumberComplete ? job.result.rollNumber : undefined,
        };
      }),
    );
  }, [batch, onQueueChange, queueSig]);
  useEffect(() => {
    if (!onBindQueueActions) return;
    if (!batch) {
      onBindQueueActions(null);
      return;
    }
    onBindQueueActions({
      discardByUri: (uri: string) => {
        void batch.discardByUri(uri).catch((e) => setCaptureNotice(String(e)));
      },
      forgetByUris: (uris: string[]) => {
        void batch.forgetByUris(uris).catch((e) => setCaptureNotice(String(e)));
      },
    });
    return () => onBindQueueActions(null);
  }, [batch, onBindQueueActions]);
  useEffect(() => {
    if (!batch) return;
    const hasAnswers = (result: NonNullable<(typeof batch.jobs)[0]['result']>) =>
      Boolean(
        result.answers &&
          Object.values(result.answers).some((value) =>
            Array.isArray(value) ? value.length > 0 : Boolean(value),
          ),
      );

    for (const job of batch.jobs) {
      if (job.discarded || job.delivered || !job.result || committing.current.has(job.captureId)) continue;
      // A readable sheet with an incomplete roll still belongs in Captured
      // for manual review, even if the student left every answer blank.
      const usable = hasAnswers(job.result) || (job.result.ok && job.result.rollNumberComplete === false);
      const canDeliver =
        usable &&
        (job.state === 'COMPLETED' || job.state === 'NEEDS_REVIEW' || job.state === 'FAILED');
      if (!canDeliver) {
        if (
          !usable &&
          (job.state === 'COMPLETED' || job.state === 'NEEDS_REVIEW' || job.state === 'FAILED') &&
          (Number(job.progress) || 0) >= 100
        ) {
          void batch
            .markFailed(
              job,
              job.result.error ||
                job.result.message ||
                job.error ||
                'Could not read any answers. Retake closer with the full sheet flat and all four corners visible.',
            )
            .catch((e) => setCaptureNotice(String(e)));
        }
        continue;
      }
      committing.current.add(job.captureId);
      void batch
        .deliver(job, onScanned)
        .catch((e) => setCaptureNotice(String(e)))
        .finally(() => committing.current.delete(job.captureId));
    }
  }, [batch, queueSig, onScanned]);
  useEffect(() => {
    if (!visible || !batch) return;
    const alreadySubmitted = new Set(
      (existingScannedRolls || []).map((roll) => String(roll || '').trim().toUpperCase()).filter(Boolean),
    );
    for (const job of batch.jobs) {
      if (job.discarded || !job.delivered || !job.result) continue;
      const roll = String(job.result.rollNumber || '').trim().toUpperCase();
      if (job.result.rollNumberComplete && roll && alreadySubmitted.has(roll)) continue;
      onScanned(job.result, job.uri);
    }
  }, [batch, visible, queueSig, onScanned, existingScannedRolls]);
  useEffect(() => {
    if (!batch || !existingScannedRolls?.length) return;
    const submitted = new Set(
      existingScannedRolls.map((roll) => String(roll || '').trim().toUpperCase()).filter(Boolean),
    );
    const stillWorking = new Set(
      (capturedRollNumbers || []).map((roll) => String(roll || '').trim().toUpperCase()).filter(Boolean),
    );
    const uris = batch.jobs
      .filter((job) => {
        if (job.discarded || !job.result?.rollNumberComplete) return false;
        const roll = String(job.result?.rollNumber || '').trim().toUpperCase();
        return Boolean(roll && submitted.has(roll) && !stillWorking.has(roll));
      })
      .map((job) => job.uri);
    if (uris.length) void batch.forgetByUris(uris).catch((e) => setCaptureNotice(String(e)));
  }, [batch, capturedRollNumbers, existingScannedRolls, queueSig]);
  const insets = useSafeAreaInsets();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [cameraReady, setCameraReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      setAppActive(next === 'active');
      if (next !== 'active') setCameraReady(false);
    });
    return () => sub.remove();
  }, []);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const camera = useCameraEngine(cameraRef);
  const [cameraSession, setCameraSession] = useState(0);
  useEffect(() => {
    if (!visible || !camera.cameraError) return;
    setCameraReady(false);
    setCameraSession(session => session + 1);
    setCaptureNotice('Camera restarted. Hold the full sheet steady and capture again.');
  }, [visible, camera.cameraError]);
  const viewport = useWindowDimensions();
  const pictureDimensions = camera.pictureSize?.match(/^(\d+)[x×](\d+)$/);
  const shortSide = pictureDimensions ? Math.min(+pictureDimensions[1], +pictureDimensions[2]) : 3;
  const longSide = pictureDimensions ? Math.max(+pictureDimensions[1], +pictureDimensions[2]) : 4;
  const previewAspect = viewport.width > viewport.height ? longSide / shortSide : shortSide / longSide;
  const previewWidth = Math.min(viewport.width, viewport.height * previewAspect);
  const previewHeight = previewWidth / previewAspect;
  const autoCapture = useAutoCaptureEngine();
  const [state, dispatch] = useScannerState();
  useAutoResume(state.phase, dispatch);

  // Each visible session owns its cancellation and shutter token. A late
  // response from a closed session cannot commit into a newly opened one.
  const cancelledRef = useMemo(() => ({ current: !visible }), [visible]);
  const shutterLockRef = useMemo(() => ({ current: false }), [visible]);
  const evaluatedTickRef = useRef<object | null>(null);

  useEffect(() => {
    cancelledRef.current = !visible;
    setCapturedAt(0);
    if (visible) { shutterLockRef.current = false; dispatch({ type: 'RETAKE' }); setCameraReady(false); }
    return () => {
      cancelledRef.current = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelledRef.current = true;
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  const detectionEnabled =
    visible && appActive && cameraReady && !importing && !capturing && state.phase === 'idle' && Boolean(batch) && Boolean(permission?.granted);
  const { tick, stop: stopDetection } = useLiveDetectionLoop({ enabled: detectionEnabled, camera });

  const ready = Boolean(tick && evaluateReadiness(tick).fullyReady && (!autoCapture.waitingForRemoval || autoCapture.isReplacement(tick)));
  const captureAndProcess = useCallback(async (manual = false) => {
    if (shutterLockRef.current || state.phase !== 'idle' || !detectionEnabled) return;
    if (!manual && (!tick || !evaluateReadiness(tick).fullyReady || autoCapture.waitingForRemoval)) return;
    shutterLockRef.current = true;
    setCapturing(true);
    try {
      await stopDetection();
      autoCapture.reset();
      const photo = await camera.captureOmrStill();
      if (cancelledRef.current) return;
      if (!photo?.uri) throw new Error('Capture failed. Try again.');
      await enqueueCapture(photo.uri);
      autoCapture.markCaptured(tick?.markSignature);
      if (!cancelledRef.current) {
        setCapturedAt(Date.now());
        setCaptureNotice('');
      }
      // The strict server pipeline validates the final still independently.

    } catch (e) {
      if (!cancelledRef.current) dispatch({ type: 'FAILED', uri: null,
        message: e instanceof Error ? e.message : 'Capture failed. Try again.' });
    } finally { shutterLockRef.current = false; setCapturing(false); }
  }, [autoCapture, camera, cancelledRef, dispatch, detectionEnabled, tick, shutterLockRef, state.phase, stopDetection, enqueueCapture]);

  const importSheet = async (source: 'image' | 'file') => {
    if (shutterLockRef.current || state.phase !== 'idle') return;
    shutterLockRef.current = true;
    setImporting(true);
    await stopDetection();
    try {
      let uri: string | undefined;
      if (source === 'image') {
        const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
        if (!picked.canceled) uri = picked.assets[0]?.uri;
      } else {
        const picked = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/heic', 'image/webp'], copyToCacheDirectory: true, multiple: false });
        if (!picked.canceled) uri = picked.assets[0]?.uri;
      }
      if (!uri || cancelledRef.current) return;
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || (info.size ?? 0) > 15 * 1024 * 1024) throw new Error('Choose an original sheet image smaller than 15 MB.');
      dispatch({ type: 'REVIEW_CAPTURE', uri });
    } catch (e) {
      if (!cancelledRef.current) Alert.alert('Could not import sheet', e instanceof Error ? e.message : 'Choose a readable image file.');
    } finally { shutterLockRef.current = false; setImporting(false); }
  };
  const useImage = () => {
    if (!state.photoUri || shutterLockRef.current) return;
    shutterLockRef.current = true;
    dispatch({ type: 'CAPTURED', uri: state.photoUri });
    void enqueueCapture(state.photoUri).then(() => dispatch({ type: 'RETAKE' })).catch(e => dispatch({ type: 'FAILED', uri: state.photoUri, message: String(e) })).finally(() => { shutterLockRef.current = false; });
  };

  useEffect(() => {
    if (!detectionEnabled || !tick || shutterLockRef.current || evaluatedTickRef.current === tick) return;
    evaluatedTickRef.current = tick;
    const { shouldFire } = autoCapture.evaluate(tick);
    if (shouldFire) void captureAndProcess();
  }, [autoCapture, captureAndProcess, detectionEnabled, tick]);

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
    if (!state.photoUri || shutterLockRef.current) return;
    shutterLockRef.current = true;
    dispatch({ type: 'CAPTURED', uri: state.photoUri });
    void enqueueCapture(state.photoUri, quad).then(() => dispatch({ type: 'RETAKE' })).catch(e => dispatch({ type: 'FAILED', uri: state.photoUri, message: String(e) })).finally(() => { shutterLockRef.current = false; });
  };

  const busy = state.phase === 'processing' || capturing;
  const reviewing = state.phase === 'review-capture';
  const manualAdjusting = state.phase === 'manual-adjust';
  const tooSmall = isDocumentTooSmall(tick?.fillFraction ?? null);
  const paperFound = Boolean(
    tick &&
      evaluateReadiness(tick).documentVisible &&
      tick.overlay?.documentQuad?.length === 4,
  );
  // OMR-01: green/"ready" only when every capture gate passes (`ready`); a merely visible sheet is "found".
  const capturePhase: CapturePhase = capturing ? 'capturing' : ready ? 'ready' : paperFound ? 'found' : 'searching';
  const liveText = tick
    ? tick.status === 'error'
      ? networkErrorMessage(tick.message)
      : tooSmall
        ? MOVE_CLOSER_TEXT
        : null
    : null;
  const activeJob = batch?.jobs.find((job) => !job.discarded && !job.delivered && !['FAILED'].includes(job.state));
  const activeSheetNumber = batch
    ? batch.jobs.filter((job) => !job.discarded).findIndex((job) => job === activeJob) + 1
    : 0;
  const capturedCount = batch?.jobs.filter((job) => !job.discarded).length || 0;
  const statusText = busy
    ? 'Saving sheet…'
    : activeJob
      ? `Sheet ${activeSheetNumber || capturedCount} · ${Math.max(0, Math.min(100, Number(activeJob.progress) || 0))}%`
      : capturedAt
        ? 'Got it — next sheet'
        : batchError ||
          captureNotice ||
          (ready
            ? 'Hold still — capturing automatically'
            : autoCapture.waitingForRemoval
              ? 'Lift sheet, place the next one'
              : liveText || (paperFound ? 'Sheet found — show all four corners' : 'Point camera at the OMR sheet'));

  let body = null;
  if (!permission) {
    body = (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color="#fff" />
        <Text style={{ color: '#F8FAFC', marginTop: 12, fontWeight: '700' }}>Opening camera…</Text>
      </View>
    );
  } else if (!permission.granted) {
    body = <PermissionGate canAskAgain={permission.canAskAgain} onRequest={() => void requestPermission()} onCancel={onClose} />;
  } else {
    body = (
      <View style={styles.root}>
        {/* Match the still aspect ratio so the live overlay never describes
            sensor pixels cropped out of a tall phone preview. */}
        <View style={{ position: 'absolute', width: previewWidth, height: previewHeight,
          left: (viewport.width - previewWidth) / 2, top: (viewport.height - previewHeight) / 2 }}>
        {appActive && <CameraView
          key={cameraSession}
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
          onCameraReady={() => { void camera.onCameraReady().then(() => setCameraReady(true)); }}
          onMountError={() => { setCameraReady(false); dispatch({ type: 'FAILED', uri: null, message: 'Camera unavailable. Close the scanner, close other camera apps, and try again.' }); }}
        />}
        {state.phase === 'idle' ? (
          <CaptureOverlay
            overlay={tick?.overlay}
            phase={capturePhase}
            hint={autoCapture.waitingForRemoval ? 'Lift sheet, place the next one' : liveText}
          />
        ) : null}
        </View>
        {state.photoUri || manualAdjusting ? (
          <View style={[StyleSheet.absoluteFill, styles.stillCover]} pointerEvents="none" />
        ) : null}



        {state.photoUri && !manualAdjusting && !reviewing ? (
          <Image
            key={state.photoUri}
            source={{ uri: state.photoUri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}

        {state.phase === 'processing' ? (
          <View style={styles.busyCover} pointerEvents="none">
            <View style={styles.busyCard}>
              <ActivityIndicator color="#fff" size="large" />
              <Text style={styles.busyCardText}>Saving sheet…</Text>
              <Text style={styles.busyCardSub}>It will show with progress in Captured</Text>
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

        {reviewing && state.photoUri ? <CorrectedSheetPreview
          raw previewUri={state.photoUri} onRetake={() => dispatch({ type: 'RETAKE' })}
          onScanSheet={useImage} onClose={() => { cancelledRef.current = true; onClose(); }}
        /> : null}
        <LinearGradient
          colors={['rgba(5,10,20,0.72)', 'transparent', 'transparent', 'rgba(5,10,20,0.78)']}
          locations={[0, 0.22, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {!manualAdjusting && !reviewing ? (
          <SafeAreaView style={StyleSheet.absoluteFill} edges={['bottom']} pointerEvents="box-none">
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
              <Pressable
                style={styles.reviewBatchBtn}
                onPress={() => { cancelledRef.current = true; onClose(); }}
                accessibilityRole="button"
                accessibilityLabel="Done — review captured batch"
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
              </Pressable>
              <View style={styles.headerText}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {title || 'OMR Scanner'}
                </Text>
                {capturedCount > 0 ? (
                  <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '600', textAlign: 'center' }}>
                    {capturedCount} in batch
                  </Text>
                ) : null}
              </View>
              <Pressable
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close scanner"
                onPress={() => { cancelledRef.current = true; onClose(); }}
              >
                <Ionicons name="close" size={22} color="#fff" />
              </Pressable>
            </View>

            <View style={[styles.status, ready && styles.statusReady, paperFound && !ready && styles.statusFound]} accessibilityLiveRegion="polite">
              {detectionEnabled && !ready && !busy ? (
                <ActivityIndicator color="#4ADE80" size="small" />
              ) : (
                <Ionicons name={ready ? 'checkmark-circle' : 'scan-outline'} size={20} color={ready || paperFound ? '#4ADE80' : '#fff'} />
              )}
              <Text style={styles.statusText}>{statusText}</Text>
            </View>
            <View style={styles.spacer} pointerEvents="none" />
            <ScannerBanners banner={state.banner} />

            <View style={styles.footer}>
              <ScannerFooter
                ready={detectionEnabled && !capturing}
                canAdjust={Boolean(state.photoUri)}
                onImportImage={() => void importSheet('image')}
                onImportFile={() => void importSheet('file')}
                needsRetake={state.phase === 'failed'}
                showShutter={state.phase === 'idle'}
                busy={busy || importing}
                statusText={statusText}
                onShutter={() => void captureAndProcess(true)}
                onRetake={() => dispatch({ type: 'RETAKE' })}
                onAdjustCorners={openManualAdjust}
              />
            </View>
          </SafeAreaView>
        ) : null}

        {capturedAt && state.phase === 'idle' ? <View pointerEvents="none" style={styles.captureFlash} accessibilityLiveRegion="assertive">
          <View style={styles.captureToast}>
            <Ionicons name="checkmark-circle" size={48} color="#4ADE80" />
            <Text style={styles.captureTitle}>Sheet {capturedCount || 1} saved</Text>
            <Text style={styles.captureNext}>Check it in Captured when done</Text>
          </View>
        </View> : null}
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        cancelledRef.current = true;
        onClose();
      }}
      statusBarTranslucent
    >
      {visible ? body : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  captureFlash: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(34,197,94,0.16)', borderWidth: 5, borderColor: '#4ADE80', alignItems: 'center', justifyContent: 'center', zIndex: 21 },
  captureToast: { backgroundColor: 'rgba(5,46,22,0.94)', borderRadius: 24, paddingHorizontal: 40, paddingVertical: 24, alignItems: 'center', gap: 8 },
  captureTitle: { color: '#fff', fontSize: 26, fontWeight: '800' },
  captureNext: { color: '#BBF7D0', fontSize: 18, fontWeight: '600' },
  status: { marginHorizontal: 24, marginTop: 12, padding: 14, borderRadius: 24, backgroundColor: 'rgba(8,14,28,0.88)', flexDirection: 'row', gap: 10, alignItems: 'center', alignSelf: 'center' },
  statusReady: { borderWidth: 2, borderColor: '#4ADE80', backgroundColor: 'rgba(5,46,22,0.92)' },
  statusFound: { borderWidth: 1, borderColor: '#4ADE80' },
  statusText: { color: '#fff', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  root: { flex: 1, backgroundColor: '#050A14' },
  stillCover: { backgroundColor: '#050A14' },
  busyCover: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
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
  reviewBatchBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#166534' },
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
