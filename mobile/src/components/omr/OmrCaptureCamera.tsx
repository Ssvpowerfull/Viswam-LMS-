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

/** Prefer the largest WxH size so bubble ink stays sharp after sheet crop. */
function pickHighestPictureSize(sizes: string[]): string | undefined {
  let best: string | undefined;
  let bestArea = 0;
  for (const raw of sizes) {
    const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(raw).trim());
    if (!m) continue;
    const area = Number(m[1]) * Number(m[2]);
    if (area > bestArea) {
      bestArea = area;
      best = raw;
    }
  }
  return best || sizes[0];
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
  blurry: 'Photo is blurry — hold steady and tap again',
  dark: 'Too dark — add light and tap again',
  glare: 'Glare on the paper — tilt slightly and tap again',
  partial: 'Full sheet not in frame — move back and tap again',
  'no-corners': 'Sheet corners not visible — fit the whole sheet and tap again',
  searching: 'Sheet not found — place the sheet in the frame and tap again',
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
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const [lastStudentFound, setLastStudentFound] = useState<boolean | null>(null);
  const [capturedCount, setCapturedCount] = useState(0);
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [debugEnabled, setDebugEnabled] = useState(
    debugModeProp != null ? debugModeProp : DEFAULT_DEBUG,
  );

  const onCameraReady = async () => {
    try {
      const sizes = await cameraRef.current?.getAvailablePictureSizesAsync?.();
      if (!sizes?.length) return;
      const best = pickHighestPictureSize(sizes);
      if (best) setPictureSize(best);
      if (debugEnabled) {
        // eslint-disable-next-line no-console
        console.log(`[omr-debug] pictureSize=${best || '-'} from ${sizes.length} options`);
      }
    } catch {
      // Device may not expose sizes — capture still works at the camera default.
    }
  };

  const phaseRef = useRef<Phase>('idle');
  const cancelledRef = useRef(false);
  const shutterLockRef = useRef(false);
  const capturedRollsRef = useRef<string[]>(capturedRollNumbers || []);
  capturedRollsRef.current = capturedRollNumbers || [];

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
    return () => {
      cancelledRef.current = true;
    };
  }, [visible]);

  /** Drop the frozen photo and return to the live camera. */
  const backToIdle = (delayMs: number = RESUME_DELAY_MS) => {
    setTimeout(() => {
      if (!cancelledRef.current) {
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

  /** Quality + Adobe-style crop. Always awaits the server crop — racing it
   * away left teachers staring at the raw desk photo. */
  const qualityGate = async (uri: string): Promise<string | null> => {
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
      if (!finalCheck) return null;

      // eslint-disable-next-line no-console
      console.log(
        `[omr-crop] gate status=${finalCheck.status} crop=${finalCheck.croppedImageUrl || '-'}`,
      );

      if (
        !finalCheck.croppedImageUrl &&
        finalCheck.overlay &&
        (finalCheck.overlay.documentQuad || finalCheck.overlay.perspectiveQuad)
      ) {
        setDocOverlay(finalCheck.overlay);
      }

      const cropped = await materializeCropPreview(finalCheck.croppedImageUrl);
      if (cropped) {
        setPhotoUri(cropped);
        setShowCropped(true);
        setDocOverlay(null);
      }

      const status = finalCheck.status || '';
      if (status === 'ready' || status === 'error') return null;
      if (cropped && (status === 'partial' || status === 'no-corners')) return null;
      return RETAKE_MESSAGES[status] || finalCheck.message || 'Photo not clear — tap again';
    } catch {
      return null;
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

    const corrected = await materializeCropPreview(result.correctedImageUrl);
    if (corrected) {
      setPhotoUri(corrected);
      setShowCropped(true);
      setDocOverlay(null);
      // eslint-disable-next-line no-console
      console.log('[omr-crop] showing corrected sheet', corrected);
    }

    if (!result.ok) {
      setBannerMessage(result.error || 'Could not read this sheet');
      setPhase('failed'); // photo stays frozen — teacher taps Retake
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
        setPhase('failed'); // photo stays frozen — teacher taps Retake
        return;
      }
      setLastRoll(roll || null);
      setLastStudentFound(result.studentFound ?? null);
      setBannerMessage('Roll unclear — sheet saved; type the roll number below.');
      setPhase('invalid');
      setCapturedCount((n) => n + 1);
      onScanned(result, uri);
      backToIdle(2600);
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
      setPhase('failed'); // photo stays frozen — teacher taps Retake
      return;
    }
    if (capturedRollsRef.current.includes(roll)) {
      setLastRoll(roll);
      setPhase('duplicate');
      backToIdle(2200);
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
      backToIdle(2600);
      return;
    }

    setPhase('success');
    setCapturedCount((n) => n + 1);
    onScanned(result, uri);
    backToIdle();
  };

  /** The whole flow behind one shutter tap: freeze the photo on screen,
   * check it, then either ask for a retake or go forward automatically. */
  const onShutter = async () => {
    if (shutterLockRef.current || phaseRef.current !== 'idle') return;
    if (!cameraRef.current) return;
    shutterLockRef.current = true;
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
        return;
      }
      setPhotoUri(photo.uri); // frozen preview — teacher sees what was shot
      setShowCropped(false);
      setDocOverlay(null);

      const retakeReason = await qualityGate(photo.uri);
      if (cancelledRef.current) return;
      if (retakeReason) {
        setBannerMessage(retakeReason);
        setPhase('retake'); // photo stays frozen — teacher taps Retake
        return;
      }

      await runFullScan(photo.uri);
    } catch {
      if (!cancelledRef.current) {
        setBannerMessage('Capture failed — tap again');
        setPhase('retake');
      }
    } finally {
      if (phaseRef.current === 'idle') shutterLockRef.current = false;
    }
  };

  const busy = phase === 'checking' || phase === 'scanning';
  const needsRetake = phase === 'retake' || phase === 'failed';
  const statusText =
    phase === 'checking'
      ? showCropped
        ? 'Sheet cropped — checking…'
        : 'Detecting sheet edges…'
      : phase === 'scanning'
        ? showCropped
          ? 'Reading answers…'
          : 'Cropping sheet & reading…'
        : capturedCount > 0
          ? `${capturedCount} sheet${capturedCount === 1 ? '' : 's'} captured — tap for the next`
          : 'Fit the sheet in the frame, then tap';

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
          animateShutter={false}
          autofocus="on"
          pictureSize={pictureSize}
          onCameraReady={() => void onCameraReady()}
        />

        {/* Guide only while live — hide once a photo is frozen for check/scan. */}
        {!photoUri && phase === 'idle' ? <OmrSheetCropGuide /> : null}

        {photoUri ? (
          <Image
            key={photoUri}
            source={{ uri: photoUri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}

        {!showCropped && docOverlay ? (
          <OmrDocumentQuadOverlay
            quad={docOverlay.documentQuad || docOverlay.perspectiveQuad}
            imageWidth={docOverlay.imageWidth}
            imageHeight={docOverlay.imageHeight}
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
