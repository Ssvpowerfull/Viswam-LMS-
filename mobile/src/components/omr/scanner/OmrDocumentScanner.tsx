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
import { detectDocument } from './DocumentDetector';
import { useLiveDetectionLoop } from './useLiveDetectionLoop';
import { evaluateReadiness, isDocumentTooSmall, useAutoCaptureEngine } from './AutoCaptureEngine';
import { liveMessage, MOVE_CLOSER_TEXT, networkErrorMessage } from './QualityValidator';
import { CaptureOverlay } from './CaptureOverlay';
import { CorrectedSheetPreview } from './CorrectedSheetPreview';
import { ManualCornerEditor } from './ManualCornerEditor';
import { PermissionGate } from './PermissionGate';
import { ScannerBanners } from './ScannerBanners';
import { ScannerFooter } from './ScannerFooter';
import { useAutoResume, useScannerState } from './ScannerStateMachine';
import { useSheetProcessing } from './useSheetProcessing';
import { RollConflictModal, type RollConflictDecision } from './RollConflictModal';
import type { Quad } from './useCornerDrag';

type Props = {
  visible: boolean;
  title?: string;
  onClose: () => void;
  assessmentId?: string;
  section?: string;
  onScanned: (result: OmrScanResult, uri: string) => void;
  capturedRollNumbers?: string[];
  existingScannedRolls?: string[];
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
  section,
  onScanned,
  capturedRollNumbers,
  existingScannedRolls,
}: Props) {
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
  const [rollConflict, setRollConflict] = useState<RollConflictReview | null>(null);

  useEffect(() => {
    cancelledRef.current = !visible;
    if (visible) { shutterLockRef.current = false; dispatch({ type: 'RETAKE' }); setCameraReady(false); }
    return () => {
      cancelledRef.current = true;
    };
  }, [visible]);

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
    if (!visible && rollConflict) finishRollConflict('discard');
  }, [visible, rollConflict, finishRollConflict]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (rollConflict) {
        finishRollConflict('discard');
        return true;
      }
      cancelledRef.current = true;
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, rollConflict, finishRollConflict, onClose]);

  const { runCapture, confirmCorrection } = useSheetProcessing({
    assessmentId,
    section,
    capturedRollNumbers,
    existingScannedRolls,
    onScanned,
    dispatch,
    isCancelled: () => cancelledRef.current,
    reviewRollConflict,
  });

  const detectionEnabled =
    visible && appActive && cameraReady && !importing && !capturing && state.phase === 'idle' && Boolean(permission?.granted);
  const { tick, stop: stopDetection } = useLiveDetectionLoop({ enabled: detectionEnabled, camera });

  const ready = Boolean(tick && evaluateReadiness(tick).fullyReady);
  const captureAndProcess = useCallback(async () => {
    if (shutterLockRef.current || state.phase !== 'idle' || !ready) return;
    shutterLockRef.current = true;
    setCapturing(true);
    await stopDetection();
    autoCapture.reset();
    try {
      const photo = await camera.captureOmrStill();
      if (cancelledRef.current) return;
      if (!photo?.uri) throw new Error('Capture failed. Try again.');
      // Final still must be re-detected: live corners may be stale or use a different orientation.
      const controller = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 12000);
      let finalCheck;
      try { finalCheck = await detectDocument(photo.uri, controller.signal); }
      finally { clearTimeout(deadline); }
      if (cancelledRef.current) return;
      if (!evaluateReadiness(finalCheck).fullyReady) {
        dispatch({ type: 'FAILED', uri: photo.uri,
          message: finalCheck.message || 'The sheet moved or became unclear. Retake with all edges visible.' });
        return;
      }
      dispatch({ type: 'REVIEW_CAPTURE', uri: photo.uri });
    } catch (e) {
      if (!cancelledRef.current) dispatch({ type: 'FAILED', uri: null,
        message: e instanceof Error ? e.message : 'Capture failed. Try again.' });
    } finally { shutterLockRef.current = false; setCapturing(false); }
  }, [autoCapture, camera, cancelledRef, dispatch, ready, shutterLockRef, state.phase, stopDetection]);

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
    void runCapture(state.photoUri).finally(() => { shutterLockRef.current = false; });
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
    void runCapture(state.photoUri, quad).finally(() => { shutterLockRef.current = false; });
  };

  const busy = state.phase === 'processing' || capturing;
  const reviewing = state.phase === 'review-capture';
  const manualAdjusting = state.phase === 'manual-adjust';
  const showingCorrection = state.phase === 'confirm-correction' && Boolean(state.pendingCorrection);
  const tooSmall = isDocumentTooSmall(tick?.fillFraction ?? null);
  const liveText = tick ? (tick.status === 'error' ? networkErrorMessage(tick.message) : tooSmall ? MOVE_CLOSER_TEXT : tick.message || liveMessage(tick.status)) : null;
  const statusText = busy ? (capturing ? 'Capturing…' : 'Correcting and reading sheet…')
    : ready ? 'Document detected · Hold steady' : liveText || 'Searching for document…';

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
            allCornersFound={Boolean(tick?.allCornersFound)}
            confidence={tick?.confidence}
            ready={ready}
          />
        ) : null}
        </View>
        {state.photoUri || showingCorrection || manualAdjusting ? (
          <View style={[StyleSheet.absoluteFill, styles.stillCover]} pointerEvents="none" />
        ) : null}



        {state.photoUri && !manualAdjusting && !showingCorrection && !reviewing ? (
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
              <Text style={styles.busyCardSub}>Checking every answer and required field</Text>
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
        {showingCorrection && state.pendingCorrection ? (
          <CorrectedSheetPreview
            previewUri={state.pendingCorrection.previewUri}
            onClose={() => { cancelledRef.current = true; onClose(); }}
            onRetake={() => dispatch({ type: 'RETAKE' })}
            onScanSheet={() => {
              if (!state.pendingCorrection || shutterLockRef.current) return;
              shutterLockRef.current = true;
              void confirmCorrection(state.pendingCorrection).finally(() => { shutterLockRef.current = false; });
            }}
          />
        ) : null}

        <LinearGradient
          colors={['rgba(5,10,20,0.72)', 'transparent', 'transparent', 'rgba(5,10,20,0.78)']}
          locations={[0, 0.22, 0.72, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {!manualAdjusting && !showingCorrection && !reviewing ? (
          <SafeAreaView style={StyleSheet.absoluteFill} edges={['bottom']} pointerEvents="box-none">
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 10 }]}>
              <Pressable
                style={styles.closeBtn}
                onPress={() => { cancelledRef.current = true; onClose(); }}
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

            <View style={[styles.status, ready && styles.statusReady]} accessibilityLiveRegion="polite">
              <Ionicons name={ready ? 'checkmark-circle' : 'scan-outline'} size={20} color={ready ? '#5EEAD4' : '#fff'} />
              <Text style={styles.statusText}>{statusText}</Text>
            </View>
            <View style={styles.spacer} pointerEvents="none" />
            <ScannerBanners banner={state.banner} />

            <View style={styles.footer}>
              <ScannerFooter
                ready={ready && !busy}
                canAdjust={Boolean(state.photoUri)}
                onImportImage={() => void importSheet('image')}
                onImportFile={() => void importSheet('file')}
                needsRetake={state.phase === 'failed'}
                showShutter={state.phase === 'idle'}
                busy={busy}
                statusText={statusText}
                onShutter={() => void captureAndProcess()}
                onRetake={() => dispatch({ type: 'RETAKE' })}
                onAdjustCorners={openManualAdjust}
              />
            </View>
          </SafeAreaView>
        ) : null}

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
  status: { marginHorizontal: 24, marginTop: 12, padding: 14, borderRadius: 24, backgroundColor: 'rgba(8,14,28,0.88)', flexDirection: 'row', gap: 10, alignItems: 'center', alignSelf: 'center' },
  statusReady: { borderWidth: 1, borderColor: '#5EEAD4' },
  statusText: { color: '#fff', fontSize: 14, fontWeight: '600', flexShrink: 1 },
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
