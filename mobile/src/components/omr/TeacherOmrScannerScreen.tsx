import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TeacherOmrRosterUpload } from './TeacherOmrRosterUpload';
import { omrRollKey, omrStudentLabel, type OmrRosterData } from '@/src/lib/omr-api';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { useAuth } from '@/src/lib/auth';
import {
  teacherListOmrAssessments,
  teacherListOmrResults,
  teacherSubmitOmrSheets,
  type OmrAssessment,
  type OmrScanMeta,
  type OmrScanResult,
  type OmrSheetAnswers,
  type OmrSheetResult,
  type RollNumberDigit,
} from '@/src/lib/omr-api';
import { productCodesMatchCatalog } from '@/src/lib/product-catalog';
import { OmrDocumentScanner, type OmrQueueActions, type OmrQueueJob } from './scanner/OmrDocumentScanner';
import { processDocument } from './scanner/OmrProcessor';
import { networkErrorMessage } from './scanner/QualityValidator';
import {
  RollConflictModal,
  type RollConflictDecision,
} from './scanner/RollConflictModal';
import { withEditedRoll } from './scanner/rollNumberEdit';
import { pendingDecisionText, pendingDecisions, waitAtLeast } from './scanner/unsureQuestions';
import { RollBoxPreview } from './scanner/RollBoxPreview';
import { resolveMediaUrl } from '@/src/lib/media-url';
import {
  formatTestNameMismatchAlert,
  sheetTestNameMismatch,
} from '@/src/lib/omr-sheet-validation';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Step = 'program' | 'class' | 'section' | 'assessment' | 'scan';

const OMR_OPTIONS = ['A', 'B', 'C', 'D'] as const;
const SECTION_OPTIONS = ['A', 'B', 'C', 'D', 'E'] as const;
const MAX_OMR_IMAGE_BYTES = 15 * 1024 * 1024;

type CapturedSheet = {
  id: string;
  uri: string;
  capturedAt: string;
  rollNumber: string;
  /** Question number → selected choices (usually one). */
  answers: OmrSheetAnswers;
  editingAnswers: boolean;
  scanResult: OmrScanResult;
  /** Teacher-confirmed program/test-name — prefilled from the scan, editable. */
  program: string | null;
  testName: string | null;
  /** Raw CV header read. Used only to validate the already-selected paper. */
  detectedProgram: string | null;
  detectedTestName: string | null;
};

type CapturedListRow =
  | { key: string; kind: 'ready'; sheetNumber: number; sheet: CapturedSheet }
  | { key: string; kind: 'processing'; sheetNumber: number; job: OmrQueueJob }
  | { key: string; kind: 'failed'; sheetNumber: number; job: OmrQueueJob };

function formatExamDate(value?: string) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function answeredCount(answers: OmrSheetAnswers, totalQuestions: number) {
  let n = 0;
  for (let q = 1; q <= totalQuestions; q++) {
    if ((answers[String(q)] || []).length) n += 1;
  }
  return n;
}

/** Keep the review indicator visible until the roll has been completed. */
function rollNeedsManualCheck(sheet: CapturedSheet): boolean {
  const roll = String(sheet.rollNumber || '').trim();
  const digits = roll.replace(/\D/g, '');
  if (!digits || digits === '0') return true;
  return sheet.scanResult.rollNumberComplete === false;
}

/** Mirrors the backend's finalize_roll_number trim/gap rule: leading and
 * trailing empty columns are dropped, but a gap between two filled columns
 * keeps the roll incomplete (never invents a digit for it). */
function rollFromDigitBoxes(boxes: string[]): { rollNumber: string; complete: boolean } {
  const first = boxes.findIndex((d) => d !== '');
  if (first < 0) return { rollNumber: '', complete: false };
  let last = first;
  boxes.forEach((d, i) => {
    if (d !== '') last = i;
  });
  const used = boxes.slice(first, last + 1);
  return { rollNumber: used.join(''), complete: used.every((d) => d !== '') };
}

/** Positions (1-indexed) the scanner couldn't confidently read — used to
 * tell the teacher exactly which digit(s) to check instead of a blanket
 * "unclear" message. */
function rollProblemPositions(digits: RollNumberDigit[] | undefined, expectedLength?: number): number[] {
  if (!digits?.length) return [];
  if (expectedLength === digits.length) {
    return digits.filter((d) => d.status !== 'confident').map((d) => d.position);
  }
  const used = digits.filter((d) => d.status !== 'unmarked').map((d) => d.position);
  // Nothing read at all — don't list every empty column (that made
  // "Check digits 1, 2, … 10" flash behind the submit dialog).
  if (!used.length) return [];
  const first = Math.min(...used);
  const last = Math.max(...used);
  // Columns outside the roll's span are blanks the student never filled. On a
  // 10-column grid a two-digit roll leaves eight of them, and listing those as
  // unclear put "Check digits 1, 2, 3, 4, 5, 6, 7, 8 — unclear" on every sheet
  // including the ones read perfectly. Report only the columns the roll
  // actually occupies that came back unconvincing.
  return digits
    .filter((d) => d.position >= first && d.position <= last && d.status !== 'confident')
    .map((d) => d.position);
}

const digitBoxStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  box: {
    width: 28,
    height: 36,
    borderRadius: 8,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    padding: 0,
  },
});

/** Ten-box roll-number entry seeded from the scanner's per-column read.
 * Boxes for columns the scanner flagged (unmarked / ambiguous / low-
 * confidence) are outlined so the teacher can see exactly which digit(s)
 * to verify or correct, instead of guessing across the whole field. */
function RollDigitStrip({
  digits,
  expectedLength,
  value,
  onChange,
  colors,
  isDark,
}: {
  digits: RollNumberDigit[] | undefined;
  expectedLength?: number;
  value: string;
  onChange: (value: string, complete: boolean) => void;
  colors: ReturnType<typeof useAppAppearance>['colors'];
  isDark: boolean;
}) {
  const count = digits?.length || 10;
  const seed = (): string[] => {
    const chars = value.replace(/[^0-9]/g, '').split('');
    const ocr = digits?.length === count ? digits.map((d) => d.digit ?? '') : null;
    const ocrRoll = ocr ? rollFromDigitBoxes(ocr).rollNumber : '';
    if (ocr && ocrRoll === chars.join('')) return ocr;
    return Array.from({ length: count }, (_, i) => chars[i] ?? '');
  };
  const [boxes, setBoxes] = useState<string[]>(seed);
  const refs = useRef<Array<TextInput | null>>([]);

  useEffect(() => {
    setBoxes((prev) => {
      const fromBoxes = rollFromDigitBoxes(prev).rollNumber;
      const fromValue = value.replace(/[^0-9]/g, '');
      if (fromValue === fromBoxes) return prev;
      return seed();
    });
    // Only re-seed when the roll string changes from outside (conflict modal).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const setDigit = (i: number, char: string) => {
    const next = [...boxes];
    next[i] = char;
    setBoxes(next);
    const { rollNumber, complete } = rollFromDigitBoxes(next);
    onChange(rollNumber, complete && (!expectedLength || rollNumber.length === expectedLength));
  };

  const firstFilled = boxes.findIndex((d) => d !== '');
  let lastFilled = firstFilled;
  boxes.forEach((d, i) => {
    if (d !== '') lastFilled = i;
  });

  return (
    <View style={digitBoxStyles.row}>
      {boxes.map((d, i) => {
        const status = digits?.[i]?.status;
        const inSpan = firstFilled >= 0 && i >= firstFilled && i <= lastFilled;
        const flagged =
          status === 'ambiguous' ||
          status === 'low-confidence' ||
          (status === 'unmarked' && (inSpan || expectedLength === count) && !d);
        const borderColor = flagged
          ? status === 'unmarked'
            ? colors.danger
            : colors.accent
          : colors.border;
        return (
          <TextInput
            key={i}
            ref={(r) => {
              refs.current[i] = r;
            }}
            value={d}
            onChangeText={(text) => {
              const clean = text.replace(/[^0-9]/g, '').slice(-1);
              setDigit(i, clean);
              if (clean && i < count - 1) refs.current[i + 1]?.focus();
            }}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Backspace' && !boxes[i] && i > 0) {
                refs.current[i - 1]?.focus();
              }
            }}
            keyboardType="number-pad"
            maxLength={1}
            style={[
              digitBoxStyles.box,
              {
                borderColor,
                backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.bg,
                color: colors.text,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function omrClassChip(raw: string): string {
  const s = String(raw || '')
    .trim()
    .replace(/^class\s+/i, '')
    .replace(/(\d+)\s*(st|nd|rd|th)\b/i, '$1');
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s;
}

/** Teacher OMR hub: Program → Class → Section → Assessment → Scan (no bottom-nav entry). */
export function TeacherOmrScannerScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  const { user } = useAuth();
  const { colors, isDark } = useAppAppearance();

  const [loading, setLoading] = useState(true);
  const [roster, setRoster] = useState<OmrRosterData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [omrCatalog, setOmrCatalog] = useState<OmrAssessment[]>([]);
  const [step, setStep] = useState<Step>('program');
  const [productCode, setProductCode] = useState<string | null>(null);
  const [classNumber, setClassNumber] = useState<string | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [assessmentId, setAssessmentId] = useState<string | null>(null);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(false);
  const [sheets, setSheets] = useState<CapturedSheet[]>([]);
  const [queueJobs, setQueueJobs] = useState<OmrQueueJob[]>([]);
  const queueActionsRef = useRef<OmrQueueActions>({
    discardByUri: () => {},
    forgetByUris: () => {},
  });
  const handleQueueChange = useCallback((jobs: OmrQueueJob[]) => {
    setQueueJobs((prev) => {
      const nextSig = jobs
        .map((j) => `${j.captureId}:${j.state}:${j.progress}:${j.stage}:${j.delivered ? 1 : 0}:${j.discarded ? 1 : 0}:${j.error || ''}`)
        .join('|');
      const prevSig = prev
        .map((j) => `${j.captureId}:${j.state}:${j.progress}:${j.stage}:${j.delivered ? 1 : 0}:${j.discarded ? 1 : 0}:${j.error || ''}`)
        .join('|');
      return nextSig === prevSig ? prev : jobs;
    });
  }, []);
  const bindQueueActions = useCallback((actions: OmrQueueActions | null) => {
    queueActionsRef.current = {
      discardByUri: actions?.discardByUri || (() => {}),
      forgetByUris: actions?.forgetByUris || (() => {}),
    };
  }, []);
  const forgetSubmittedUris = useCallback((uris: string[]) => {
    const unique = [...new Set(uris.filter(Boolean))];
    if (!unique.length) return;
    const drop = new Set(unique);
    setQueueJobs((prev) => prev.filter((job) => !drop.has(job.uri)));
    queueActionsRef.current.forgetByUris(unique);
  }, []);
  /** Rolls already submitted for this assessment at this school (hard-block duplicates). */
  const [existingScannedRolls, setExistingScannedRolls] = useState<string[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [uploading, setUploading] = useState(false);
  const [pendingGalleryUris, setPendingGalleryUris] = useState<string[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [galleryRollConflict, setGalleryRollConflict] = useState<{
    roll: string;
    alreadyOnServer: boolean;
    resolve: (decision: RollConflictDecision) => void;
  } | null>(null);

  const reviewGalleryRollConflict = useCallback((roll: string, alreadyOnServer: boolean) => {
    return new Promise<RollConflictDecision>((resolve) => {
      setGalleryRollConflict({ roll, alreadyOnServer, resolve });
    });
  }, []);

  const finishGalleryRollConflict = useCallback(
    (decision: RollConflictDecision) => {
      const pending = galleryRollConflict;
      setGalleryRollConflict(null);
      pending?.resolve(decision);
    },
    [galleryRollConflict],
  );

  /** Same discard-or-edit-roll conflict prompt as the gallery-review flow,
   * but for duplicates found during the final submit — either a client-side
   * pre-check or a 409 from the server. */
  const [submitRollConflict, setSubmitRollConflict] = useState<{
    roll: string;
    alreadyOnServer: boolean;
    resolve: (decision: RollConflictDecision) => void;
  } | null>(null);

  const reviewSubmitRollConflict = useCallback((roll: string, alreadyOnServer: boolean) => {
    return new Promise<RollConflictDecision>((resolve) => {
      setSubmitRollConflict({ roll, alreadyOnServer, resolve });
    });
  }, []);

  const finishSubmitRollConflict = useCallback(
    (decision: RollConflictDecision) => {
      const pending = submitRollConflict;
      setSubmitRollConflict(null);
      pending?.resolve(decision);
    },
    [submitRollConflict],
  );

  /** Reset the wizard back to the program list (used when the screen is
   * re-opened). Only called when there are no unsubmitted sheets, so a quick
   * hop to "View results" and back never loses a teacher's scans. */
  const resetToProgramStep = useCallback(() => {
    setCameraOpen(false);
    setPendingGalleryUris([]);
    setAssessmentId(null);
    setSection(null);
    setClassNumber(null);
    setProductCode(null);
    setExistingScannedRolls([]);
    setQueueJobs([]);
    setStep('program');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const published = await teacherListOmrAssessments().catch((err: unknown) => {
        setLoadError(err instanceof Error ? err.message : 'Could not load OMR papers');
        return [] as OmrAssessment[];
      });
      setOmrCatalog(published);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // This route lives inside the teacher Tabs navigator, so it stays mounted
  // after "Done" / back. Without this, re-opening OMR Scanner from Account
  // showed the stale (now empty) scan step instead of the program list.
  const hasFocusedOnceRef = useRef(false);
  const sheetsRef = useRef(sheets);
  /** Blocks Android back while the post-submit alert is open (back was popping to assessment). */
  const suppressHardwareBackRef = useRef(false);
  sheetsRef.current = sheets;
  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      if (sheetsRef.current.length === 0) {
        resetToProgramStep();
        void load();
      }
    }, [load, resetToProgramStep]),
  );

  const products = useMemo(() => {
    const byCode = new Map<
      string,
      { code: string; name: string; classes: Set<string> }
    >();

    const addProgram = (code: string, name: string, classRaw?: string) => {
      const trimmed = String(code || '').trim();
      if (!trimmed) return;
      const key = trimmed.toUpperCase();
      let matchedKey = key;
      for (const [existingKey, existing] of byCode) {
        if (
          productCodesMatchCatalog(
            existing.code,
            trimmed,
            name,
            existing.name,
          )
        ) {
          matchedKey = existingKey;
          break;
        }
      }
      if (!byCode.has(matchedKey)) {
        byCode.set(matchedKey, {
          code: trimmed,
          name: name || trimmed,
          classes: new Set(),
        });
      }
      const classKey = omrClassChip(classRaw || '');
      if (classKey) byCode.get(matchedKey)!.classes.add(classKey);
    };

    for (const a of omrCatalog) {
      if (!a.productCode) continue;
      addProgram(a.productCode, a.productName || a.productCode, a.classNumber);
    }

    return Array.from(byCode.values()).map((p) => ({
      code: p.code,
      name: p.name,
      classes: Array.from(p.classes).sort(
        (a, b) => Number(a) - Number(b) || a.localeCompare(b),
      ),
    }));
  }, [omrCatalog]);

  const selectedProduct = products.find((p) => p.code === productCode) || null;

  const classOptions = useMemo(() => {
    if (selectedProduct?.classes.length) return selectedProduct.classes;
    const fromPapers = omrCatalog
      .filter((a) =>
        productCodesMatchCatalog(selectedProduct?.code, a.productCode, a.productName, selectedProduct?.name),
      )
      .map((a) => omrClassChip(a.classNumber))
      .filter(Boolean);
    const unique = [...new Set(fromPapers)];
    return unique;
  }, [selectedProduct, omrCatalog]);

  // Fixed defaults — section is a free choice for grading, not gated by assignment data.
  const sectionOptions = SECTION_OPTIONS;

  const selectedAssessment = assessments.find((a) => a.id === assessmentId) || null;
  const totalQuestions = Math.max(1, Number(selectedAssessment?.totalQuestions) || 1);

  useEffect(() => {
    if (step !== 'assessment' || !productCode || !classNumber) return;
    let cancelled = false;
    setAssessmentsLoading(true);
    void teacherListOmrAssessments({
      productCode,
      classNumber: classNumber && classNumber !== 'All' ? classNumber : undefined,
      section: section || undefined,
    })
      .then((list) => {
        if (!cancelled) setAssessments(list);
      })
      .catch(() => {
        if (!cancelled) setAssessments([]);
      })
      .finally(() => {
        if (!cancelled) setAssessmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, productCode, classNumber, section]);

  const refreshExistingScannedRolls = useCallback(async () => {
    if (!assessmentId || assessmentId === 'demo') {
      setExistingScannedRolls([]);
      return [];
    }
    try {
      const rows = await teacherListOmrResults(assessmentId);
      const rolls = [
        ...new Set(
          rows
            .filter(
              (r) =>
                String(r.section || '').trim().toUpperCase() ===
                String(section || '').trim().toUpperCase(),
            )
            .map((r) => omrRollKey(r.rollNumber))
            .filter(Boolean),
        ),
      ];
      setExistingScannedRolls(rolls);
      return rolls;
    } catch {
      // Do not retain stale duplicate locks when the refresh fails. The
      // submit endpoint still performs the authoritative duplicate check.
      setExistingScannedRolls([]);
      return [];
    }
  }, [assessmentId, section]);

  useEffect(() => {
    setExistingScannedRolls([]);
    void refreshExistingScannedRolls();
  }, [refreshExistingScannedRolls]);

  const openCamera = async () => {
    await refreshExistingScannedRolls();
    setCameraOpen(true);
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: layout.screenPadding,
          paddingTop: spacing['2'],
          paddingBottom: spacing['3'],
        },
        backBtn: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        headerText: { flex: 1, gap: 2 },
        title: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
        subtitle: { color: colors.textMuted, fontSize: 13 },
        body: {
          paddingHorizontal: layout.screenPadding,
          paddingBottom: spacing['10'],
          gap: spacing['3'],
        },
        crumb: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 6,
          marginBottom: spacing['1'],
        },
        crumbChip: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: colors.chipBg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        crumbChipText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
        sectionLabel: {
          color: colors.textMuted,
          fontSize: 12,
          fontWeight: '700',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginTop: spacing['2'],
        },
        card: {
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        },
        cardPressed: { opacity: 0.75 },
        cardIcon: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.accentMuted,
        },
        cardText: { flex: 1, gap: 2 },
        cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
        cardSub: { color: colors.textMuted, fontSize: 12 },
        empty: {
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 20,
          gap: 8,
        },
        emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
        emptySub: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
        detailsCard: {
          borderRadius: 16,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 16,
          gap: 10,
        },
        detailsTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
        detailsMeta: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
        detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
        detailPill: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 10,
          backgroundColor: colors.chipBg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        detailPillText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        instructionsBox: {
          marginTop: 2,
          padding: 12,
          borderRadius: 12,
          backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.surfaceElevated,
          borderWidth: 1,
          borderColor: colors.border,
          gap: 4,
        },
        instructionsLabel: {
          color: colors.textMuted,
          fontSize: 11,
          fontWeight: '700',
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        },
        instructionsText: { color: colors.text, fontSize: 13, lineHeight: 19 },
        scanHero: {
          borderRadius: 18,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: isDark ? '#121826' : colors.surfaceElevated,
          padding: 20,
          gap: 14,
          alignItems: 'center',
        },
        scanOrb: {
          width: 72,
          height: 72,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.accentMuted,
          overflow: 'hidden',
        },
        scanTitle: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
        scanSub: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
        primaryBtn: {
          marginTop: 4,
          minHeight: 48,
          borderRadius: 14,
          backgroundColor: colors.accent,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 18,
          flexDirection: 'row',
          gap: 8,
          alignSelf: 'stretch',
        },
        primaryBtnText: { color: '#0B1220', fontSize: 15, fontWeight: '800' },
        secondaryBtn: {
          minHeight: 44,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 14,
          flexDirection: 'row',
          gap: 8,
        },
        secondaryBtnText: { color: colors.text, fontSize: 14, fontWeight: '700' },
        galleryModalBackdrop: {
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.55)',
          justifyContent: 'flex-end',
        },
        galleryModalCard: {
          backgroundColor: colors.surface,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingHorizontal: 16,
          paddingTop: 18,
          paddingBottom: 28,
          gap: 12,
          maxHeight: '78%',
        },
        galleryModalTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
        galleryModalSub: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
        galleryThumbRow: { gap: 10, paddingVertical: 4 },
        galleryThumbWrap: { position: 'relative' },
        galleryThumb: {
          width: 88,
          height: 118,
          borderRadius: 10,
          backgroundColor: colors.border,
        },
        galleryThumbRemove: {
          position: 'absolute',
          top: -4,
          right: -4,
          backgroundColor: 'rgba(0,0,0,0.45)',
          borderRadius: 12,
        },
        galleryModalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
        sheetBlock: {
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 12,
          gap: 10,
        },
        sheetRow: {
          flexDirection: 'row',
          gap: 12,
          alignItems: 'center',
        },
        thumb: { width: 56, height: 72, borderRadius: 8, backgroundColor: colors.chipBg },
        sheetMeta: { flex: 1, gap: 6 },
        sheetTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
        sheetSub: { color: colors.textMuted, fontSize: 12 },
        progressTrack: {
          height: 8,
          borderRadius: 999,
          backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
          overflow: 'hidden',
          marginTop: 4,
        },
        progressFill: {
          height: '100%',
          borderRadius: 999,
          backgroundColor: colors.accent,
        },
        rollInput: {
          minHeight: 40,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.bg,
          paddingHorizontal: 12,
          color: colors.text,
          fontSize: 14,
          fontWeight: '600',
        },
        sheetActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
        miniBtn: {
          minHeight: 36,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.chipBg,
          paddingHorizontal: 12,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 6,
        },
        miniBtnActive: {
          borderColor: colors.accent,
          backgroundColor: colors.accentMuted,
        },
        miniBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },
        dangerText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
        answerGrid: { gap: 8, paddingTop: 4 },
        answerRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        qNum: {
          width: 36,
          color: colors.textMuted,
          fontSize: 12,
          fontWeight: '700',
        },
        optionRow: { flex: 1, flexDirection: 'row', gap: 6 },
        optionChip: {
          flex: 1,
          minHeight: 34,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : colors.bg,
        },
        optionChipOn: {
          borderColor: colors.accent,
          backgroundColor: colors.accentMuted,
        },
        optionChipText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
        optionChipTextOn: { color: colors.accent },
        actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
      }),
    [colors, isDark],
  );

  const crumbParts = [
    selectedProduct?.name,
    classNumber ? `Class ${classNumber}` : null,
    section ? `Sec ${section}` : null,
    selectedAssessment?.name,
  ].filter(Boolean) as string[];

  const leaveOmrScreen = useCallback(() => {
    if (fromAccount) {
      router.replace('/teacher/profile');
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/teacher/profile');
  }, [fromAccount, router]);

  const goBackStep = useCallback(() => {
    if (suppressHardwareBackRef.current) {
      return;
    }
    if (cameraOpen) {
      setCameraOpen(false);
      return;
    }
    if (galleryRollConflict) {
      finishGalleryRollConflict('discard');
      return;
    }
    if (submitRollConflict) {
      finishSubmitRollConflict('discard');
      return;
    }
    if (pendingGalleryUris.length > 0 && !uploading) {
      setPendingGalleryUris([]);
      return;
    }
    if (step === 'scan') {
      setStep('assessment');
      return;
    }
    if (step === 'assessment') {
      setAssessmentId(null);
      setSheets([]);
      setStep('section');
      return;
    }
    if (step === 'section') {
      setSection(null);
      setStep('class');
      return;
    }
    if (step === 'class') {
      setClassNumber(null);
      setStep('program');
      return;
    }
    leaveOmrScreen();
  }, [
    cameraOpen,
    finishGalleryRollConflict,
    finishSubmitRollConflict,
    galleryRollConflict,
    submitRollConflict,
    leaveOmrScreen,
    pendingGalleryUris.length,
    step,
    uploading,
  ]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (suppressHardwareBackRef.current) return true;
      goBackStep();
      return true;
    });
    return () => sub.remove();
  }, [goBackStep]);

  const updateSheet = (id: string, patch: Partial<CapturedSheet>) => {
    setSheets((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  /** The camera stays open and lets the teacher retry until a scan actually
   * succeeds (verified alignment) — nothing gets added to the list on a
   * failed/misaligned capture. */
  /** Camera stays open after each successful scan (batch mode) — it
   * auto-resumes polling for the next sheet on its own. */
  const handleScanned = useCallback((scanResult: OmrScanResult, uri: string) => {
    // The teacher chose the paper before opening the scanner. That selection
    // is the canonical identity used for grading; header OCR is only an
    // independent validation signal and must never overwrite it.
    const paperProgram =
      selectedAssessment?.program || scanResult.assessmentProgram || scanResult.program || null;
    const paperTestName =
      selectedAssessment?.testName || scanResult.assessmentTestName || scanResult.testName || null;
    setSheets((prev) => prev.some(sheet => sheet.uri === uri) ? prev : [
      ...prev,
      {
        id: `${Date.now()}-${prev.length + 1}`,
        uri,
        capturedAt: new Date().toISOString(),
        rollNumber: scanResult.rollNumber || '',
        answers: scanResult.answers || {},
        editingAnswers: false,
        scanResult,
        program: paperProgram,
        testName: paperTestName,
        detectedProgram: scanResult.detectedProgram ?? null,
        detectedTestName: scanResult.detectedTestName ?? null,
      },
    ]);
  }, [selectedAssessment?.program, selectedAssessment?.testName]);

  const capturedRollNumbers = useMemo(
    () => sheets.filter((s) => s.scanResult.rollNumberComplete).map((s) => s.rollNumber).filter(Boolean),
    [sheets],
  );

  /** Open gallery with multi-select → review sheet → OK to scan. */
  const uploadFromGallery = async () => {
    if (uploading) return;
    try {
      await refreshExistingScannedRolls();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to upload OMR sheets.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        // Full-quality phone photos can exceed the backend's 15 MB OMR limit
        // and React Native then reports only "Network request failed".
        quality: 0.85,
        allowsMultipleSelection: true,
        selectionLimit: 30,
        allowsEditing: false,
        exif: true,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const oversized = picked.assets.filter(
        (asset) => typeof asset.fileSize === 'number' && asset.fileSize > MAX_OMR_IMAGE_BYTES,
      );
      if (oversized.length) {
        Alert.alert(
          'Photo too large',
          `${oversized.length} selected photo${oversized.length === 1 ? ' is' : 's are'} over 15 MB. Choose a smaller photo or use the camera scanner.`,
        );
        return;
      }
      // Accept all selected images — do not hard-block on resolution (that
      // broke gallery upload). Server still warns on soft/low-res scans.
      setPendingGalleryUris(picked.assets.map((a) => a.uri).filter(Boolean));
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Could not open gallery');
    }
  };

  const removePendingUri = (uri: string) => {
    setPendingGalleryUris((prev) => prev.filter((u) => u !== uri));
  };

  const cancelPendingGallery = () => {
    if (uploading) return;
    setPendingGalleryUris([]);
    setUploadProgress(null);
  };

    const confirmPendingGallery = async () => {
    if (uploading || pendingGalleryUris.length === 0) return;
    const uris = [...pendingGalleryUris];
    setUploading(true);
    setUploadProgress({ done: 0, total: uris.length });
    let added = 0;
    let failed = 0;
    let unclearRoll = 0;
    let duplicates = 0;
    const errors: string[] = [];
    const seenRolls = new Set(
      [
        ...existingScannedRolls,
        ...sheets.filter((s) => s.scanResult.rollNumberComplete).map((s) => s.rollNumber.trim()),
      ]
        .map(omrRollKey)
        .filter(Boolean),
    );

    try {
      for (let i = 0; i < uris.length; i++) {
        const uri = uris[i];
        setUploadProgress({ done: i, total: uris.length });
        try {
          // Same OmrProcessor call the camera path uses — no separate
          // gallery code path, so both take the exact same detect ->
          // perspective-correct -> enhance -> read pipeline.
          const started = Date.now();
          let scanResult = await processDocument({
            uri,
            assessmentId: assessmentId || undefined,
            // Same section the camera path sends — the server's "already
            // scanned" check is per section, so the same roll in another
            // section must not be flagged as a duplicate.
            section: section || undefined,
          });
          await waitAtLeast(started);
          if (!scanResult.ok) {
            failed += 1;
            if (errors.length < 3) {
              const rawError = scanResult.error;
              errors.push(
                networkErrorMessage(rawError) || `Sheet ${i + 1} could not be read`,
              );
            }
            continue;
          }
          const roll = (scanResult.rollNumber || '').trim();
          const rollKey = omrRollKey(roll);
          if (
            roll &&
            scanResult.rollNumberComplete &&
            (scanResult.alreadyScanned ||
              existingScannedRolls.includes(rollKey) ||
              seenRolls.has(rollKey))
          ) {
            const alreadyOnServer =
              Boolean(scanResult.alreadyScanned) || existingScannedRolls.includes(rollKey);
            const decision = await reviewGalleryRollConflict(roll, alreadyOnServer);
            if (decision === 'discard') {
              duplicates += 1;
              if (errors.length < 3) {
                errors.push(`Already scanned · Roll ${roll} — sheet ${i + 1} skipped`);
              }
              continue;
            }
            const edited = decision.roll.trim();
            const editedKey = omrRollKey(edited);
            if (
              !edited ||
              seenRolls.has(editedKey) ||
              existingScannedRolls.includes(editedKey)
            ) {
              duplicates += 1;
              if (errors.length < 3) {
                errors.push(
                  `Roll ${edited || roll} still duplicate — sheet ${i + 1} skipped`,
                );
              }
              continue;
            }
            scanResult = withEditedRoll(scanResult, edited);
          }
          handleScanned(scanResult, uri);
          const keptRoll = omrRollKey(scanResult.rollNumber);
          if (keptRoll && scanResult.rollNumberComplete) seenRolls.add(keptRoll);
          added += 1;
          if (!scanResult.rollNumberComplete) unclearRoll += 1;
        } catch (e) {
          failed += 1;
          if (errors.length < 3) {
            errors.push(e instanceof Error ? e.message : `Sheet ${i + 1} failed`);
          }
        }
        setUploadProgress({ done: i + 1, total: uris.length });
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
      setPendingGalleryUris([]);
    }

    const parts = [`${added} sheet(s) added.`];
    if (unclearRoll) parts.push(`${unclearRoll} need roll number typed.`);
    if (duplicates) parts.push(`${duplicates} already-scanned roll(s) skipped.`);
    if (failed) parts.push(`${failed} failed.`);
    if (errors.length) parts.push(errors.join('\n'));
    Alert.alert(added ? 'Upload complete' : 'Upload failed', parts.join(' '));
  };

  const toggleAnswer = (sheetId: string, questionNumber: number, option: string) => {
    setSheets((prev) =>
      prev.map((s) => {
        if (s.id !== sheetId) return s;
        const key = String(questionNumber);
        const current = s.answers[key] || [];
        const next = current.includes(option)
          ? current.filter((value) => value !== option)
          : [...current, option].sort();
        return {
          ...s,
          answers: { ...s.answers, [key]: next },
        };
      }),
    );
  };

  const removeSheet = (id: string) => {
    const sheet = sheets.find((s) => s.id === id);
    setSheets((prev) => prev.filter((s) => s.id !== id));
    if (sheet?.uri) queueActionsRef.current.discardByUri(sheet.uri);
  };

  const removeQueueJob = (uri: string) => {
    setSheets((prev) => prev.filter((s) => s.uri !== uri));
    queueActionsRef.current.discardByUri(uri);
  };

  const capturedListRows = useMemo((): CapturedListRow[] => {
    const rows: CapturedListRow[] = [];
    const queueUris = new Set<string>();
    const submittedRolls = new Set(existingScannedRolls);
    let sheetNumber = 0;
    for (const job of queueJobs) {
      if (job.discarded) continue;
      const ready = sheets.find((sheet) => sheet.uri === job.uri);
      const roll = omrRollKey(job.rollNumber);
      // Submitted sheets stay in the device journal until forget runs; never
      // show them as "100% saved" cards when this exam already has that roll.
      if (!ready && roll && submittedRolls.has(roll) && (job.delivered || job.progress >= 100)) continue;
      queueUris.add(job.uri);
      sheetNumber += 1;
      if (ready) {
        rows.push({ key: ready.id, kind: 'ready', sheetNumber, sheet: ready });
        continue;
      }
      if (job.state === 'FAILED' && !job.delivered) {
        rows.push({ key: job.captureId, kind: 'failed', sheetNumber, job });
        continue;
      }
      // NEEDS_REVIEW / COMPLETED soft-deliver into Captured — show % until ready.
      rows.push({ key: job.captureId, kind: 'processing', sheetNumber, job });
    }
    for (const sheet of sheets) {
      if (queueUris.has(sheet.uri)) continue;
      sheetNumber += 1;
      rows.push({ key: sheet.id, kind: 'ready', sheetNumber, sheet });
    }
    return rows;
  }, [existingScannedRolls, queueJobs, sheets]);

  const readySheetCount = sheets.length;
  const scanningCount = capturedListRows.filter((row) => row.kind === 'processing').length;
  const failedCount = capturedListRows.filter((row) => row.kind === 'failed').length;

  /** Walks each conflicting sheet through the discard-or-edit-roll modal
   * (same UX as the gallery-review flow) against a local working copy, so
   * we don't race React's async setSheets — mirrors every edit/discard into
   * `sheets` state as it happens and returns what's left to submit. */
  const resolveRollConflicts = async (
    conflicts: CapturedSheet[],
    alreadyOnServer: boolean,
    working: CapturedSheet[],
  ): Promise<CapturedSheet[]> => {
    let next = working;
    for (const dupSheet of conflicts) {
      const decision = await reviewSubmitRollConflict(dupSheet.rollNumber, alreadyOnServer);
      if (decision === 'discard') {
        next = next.filter((s) => s.id !== dupSheet.id);
        setSheets((prev) => prev.filter((s) => s.id !== dupSheet.id));
      } else {
        const edited = decision.roll.trim();
        next = next.map((s) =>
          s.id === dupSheet.id
            ? { ...s, rollNumber: edited, scanResult: withEditedRoll(s.scanResult, edited) }
            : s,
        );
        updateSheet(dupSheet.id, {
          rollNumber: edited,
          scanResult: withEditedRoll(dupSheet.scanResult, edited),
        });
      }
    }
    return next;
  };

  /** Sheets already on the server win over in-batch duplicates so we only
   * ever prompt for one conflict reason at a time. For in-batch collisions,
   * the first sheet with a roll keeps it — the rest are the conflicts. */
  const findRollConflicts = (
    working: CapturedSheet[],
  ): { sheets: CapturedSheet[]; alreadyOnServer: boolean } | null => {
    const onServer = working.filter((s) =>
      existingScannedRolls.includes(s.rollNumber.trim().toUpperCase()),
    );
    if (onServer.length) return { sheets: onServer, alreadyOnServer: true };

    const byRoll = new Map<string, CapturedSheet[]>();
    for (const s of working) {
      const key = s.rollNumber.trim().toUpperCase();
      if (!byRoll.has(key)) byRoll.set(key, []);
      byRoll.get(key)!.push(s);
    }
    const inBatch: CapturedSheet[] = [];
    for (const group of byRoll.values()) {
      if (group.length > 1) inBatch.push(...group.slice(1));
    }
    return inBatch.length ? { sheets: inBatch, alreadyOnServer: false } : null;
  };

  const submitWorkingSheets = async (working: CapturedSheet[], assessmentId: string): Promise<void> => {
    if (!working.length) {
      Alert.alert('No sheets', 'All sheets were removed while resolving duplicate rolls.');
      return;
    }
    const expectedRollLength = selectedAssessment?.rollNumberLength;
    const missingRoll = working.filter((s) => {
      const roll = s.rollNumber.trim();
      return !roll || s.scanResult.rollNumberComplete === false ||
        (expectedRollLength != null && (roll.length !== expectedRollLength || !/^\d+$/.test(roll)));
    });
    if (missingRoll.length) {
      Alert.alert(
        'Roll number required',
        `Check and complete the roll number for ${missingRoll.length} sheet(s) before submitting.`,
      );
      return;
    }

    // Resolve any duplicate roll before hitting the server — teacher can
    // fix the roll inline or discard the sheet, then we re-validate (an
    // edit may collide with yet another sheet) until nothing's left to fix.
    const conflict = findRollConflicts(working);
    if (conflict) {
      const resolved = await resolveRollConflicts(conflict.sheets, conflict.alreadyOnServer, working);
      return submitWorkingSheets(resolved, assessmentId);
    }

    const withAnswers = working.filter((s) => answeredCount(s.answers, totalQuestions) > 0);
    if (!withAnswers.length) {
      Alert.alert(
        'Mark answers',
        'Enter the bubbled answers for each sheet so they can be auto-graded against the answer key.',
      );
      return;
    }

    setSubmitting(true);
    setSubmitProgress({ done: 0, total: working.length });
    try {
      const result = await teacherSubmitOmrSheets({
        assessmentId,
        uris: working.map((s) => s.uri),
        classNumber: classNumber || undefined,
        section: section || undefined,
        rollNumbers: working.map((s) => s.rollNumber.trim()),
        answersList: working.map((s) => s.answers),
        programsList: working.map((s) => s.program),
        testNamesList: working.map((s) => s.testName),
        scanMetaList: working.map<OmrScanMeta>((s) => ({
          source: 'scanned',
          detectedProgram: s.detectedProgram,
          detectedTestName: s.detectedTestName,
          rollNumberConfidence: s.scanResult?.rollNumberConfidence,
          programConfidence: s.scanResult?.programConfidence,
          testNameConfidence: s.scanResult?.testNameConfidence,
          scanConfidence: s.scanResult?.scanConfidence,
          warnings: s.scanResult?.warnings,
        })),
        correctedImageUrls: working.map((s) => s.scanResult?.correctedImageUrl),
        onProgress: setSubmitProgress,
      });

      const graded = result.sheets.filter((s) => s.status === 'manual' || s.status === 'processed');
      const avg =
        graded.length > 0
          ? Math.round(
              (graded.reduce((sum, s) => sum + (Number(s.percentage) || 0), 0) / graded.length) * 10,
            ) / 10
          : null;

      const markSubmittedLocally = () => {
        const submittedIds = new Set(working.map((s) => s.id));
        setSheets((prev) => prev.filter((s) => !submittedIds.has(s.id)));
        setExistingScannedRolls((prev) => [
          ...new Set([
            ...prev,
            ...result.sheets
              .map((s) => String(s.rollNumber || '').trim().toUpperCase())
              .filter(Boolean),
          ]),
        ]);
        forgetSubmittedUris(working.map((s) => s.uri));
      };

      // Clear the list and camera before the native alert, otherwise the
      // live preview / red digit boxes keep flashing through the dim overlay.
      markSubmittedLocally();
      setCameraOpen(false);
      setStep('scan');
      setSubmitting(false);
      setSubmitProgress(null);

      // Let the camera view finish unmounting and the list re-layout settle
      // before the native dialog animates in. Showing the alert in the same
      // frame made the whole screen visibly judder on some low-end Android
      // phones (reported on Infinix).
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => setTimeout(resolve, 250));
      });

      // Hardware back while this alert is open was previously treated as
      // goBackStep → assessment, which felt like exiting the scan flow.
      suppressHardwareBackRef.current = true;
      Alert.alert(
        'Submitted & graded',
        `${result.sheets.length} sheet(s) uploaded.${
          graded.length
            ? ` ${graded.length} graded${avg != null ? ` · avg ${avg}%` : ''}.`
            : ''
        }\n\nReady to scan the next set.`,
        [
          {
            text: 'Scan next set',
            style: 'default',
            onPress: () => {
              suppressHardwareBackRef.current = false;
              setCameraOpen(false);
              setStep('scan');
            },
          },
          {
            text: 'View results',
            style: 'cancel',
            onPress: () => {
              suppressHardwareBackRef.current = false;
              router.push('/teacher/omr-results');
            },
          },
        ],
        { cancelable: false },
      );
    } catch (e) {
      const err = e as Error & {
        alreadyScannedRolls?: string[];
        status?: number;
        partialSheets?: OmrSheetResult[];
        submittedCount?: number;
      };
      const dupRolls = new Set((err.alreadyScannedRolls || []).map((r) => r.toUpperCase()));

      if (err.partialSheets?.length) {
        const doneRolls = new Set(
          err.partialSheets
            .map((s) => String(s.rollNumber || '').trim().toUpperCase())
            .filter(Boolean),
        );
        const uploaded = working.filter((s) => doneRolls.has(s.rollNumber.trim().toUpperCase()));
        setSheets((prev) =>
          prev.filter((s) => !doneRolls.has(s.rollNumber.trim().toUpperCase())),
        );
        setExistingScannedRolls((prev) => [...new Set([...prev, ...doneRolls])]);
        forgetSubmittedUris(uploaded.map((s) => s.uri));

        const remaining = working.filter((s) => !doneRolls.has(s.rollNumber.trim().toUpperCase()));
        const conflicts = remaining.filter((s) => dupRolls.has(s.rollNumber.trim().toUpperCase()));
        if (conflicts.length) {
          setSubmitting(false);
          setSubmitProgress(null);
          Alert.alert('Some sheets uploaded', err.message);
          const resolved = await resolveRollConflicts(conflicts, true, remaining);
          return submitWorkingSheets(resolved, assessmentId);
        }
        Alert.alert('Partial submit', err.message);
      } else if (dupRolls.size) {
        // Nothing uploaded yet — let the teacher fix the duplicate roll(s)
        // inline instead of forcing them to remove and re-scan the sheet.
        const conflicts = working.filter((s) => dupRolls.has(s.rollNumber.trim().toUpperCase()));
        if (conflicts.length) {
          setSubmitting(false);
          setSubmitProgress(null);
          const resolved = await resolveRollConflicts(conflicts, true, working);
          return submitWorkingSheets(resolved, assessmentId);
        }
        Alert.alert('Already scanned', err.message);
      } else {
        Alert.alert(
          err.status === 409 ? 'Already scanned' : 'Submit failed',
          err instanceof Error ? err.message : 'Could not upload sheets',
        );
      }
    } finally {
      setSubmitting(false);
      setSubmitProgress(null);
    }
  };

  const submitSheets = async () => {
    if (!sheets.length) {
      Alert.alert('No sheets', 'Capture at least one OMR sheet before submitting.');
      return;
    }
    if (!assessmentId || assessmentId === 'demo') {
      Alert.alert(
        'No assessment selected',
        'Ask Super Admin to publish an OMR assessment for this program and class first.',
      );
      return;
    }

    const testMismatchMsg = formatTestNameMismatchAlert(
      sheets,
      selectedAssessment?.testName,
    );
    if (testMismatchMsg) {
      const proceed = await new Promise<boolean>((resolve) => {
        Alert.alert('Test name marked wrong', testMismatchMsg, [
          { text: 'Review sheets', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Submit anyway', onPress: () => resolve(true) },
        ]);
      });
      if (!proceed) return;
    }

    const undecided = sheets.filter((s) => pendingDecisions(s.scanResult, s.answers).length).length;
    if (undecided) {
      const proceed = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Questions still need your decision',
          `${undecided} sheet${undecided === 1 ? ' has' : 's have'} questions the scanner could not decide (tick, cross, dot or circled bubble). Undecided questions get no marks.`,
          [
            { text: 'Review sheets', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Submit anyway', onPress: () => resolve(true) },
          ],
        );
      });
      if (!proceed) return;
    }

    await submitWorkingSheets(sheets, assessmentId);
  };

  const renderChoice = (
    key: string,
    title: string,
    subtitle: string,
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardIcon}>
        <Ionicons name={icon} size={20} color={colors.accent} />
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );

  const assessmentSubtitle = (a: OmrAssessment) => {
    const bits = [
      a.subject,
      a.examName || null,
      `${a.totalQuestions} Q`,
      `${a.totalMarks} marks`,
      formatExamDate(a.examDate),
    ].filter(Boolean);
    return bits.join(' · ');
  };

  const questionNumbers = useMemo(
    () => Array.from({ length: totalQuestions }, (_, i) => i + 1),
    [totalQuestions],
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBackStep} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>OMR Scanner</Text>
          <Text style={styles.subtitle}>
            {user?.schoolName ? `${user.schoolName} · ` : ''}
            {step === 'program'
              ? 'Choose program'
              : step === 'class'
                ? 'Choose class'
                : step === 'section'
                  ? 'Choose section'
                  : step === 'assessment'
                    ? 'Choose assessment'
                    : 'Scan & grade sheets'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {crumbParts.length ? (
            <View style={styles.crumb}>
              {crumbParts.map((part) => (
                <View key={part} style={styles.crumbChip}>
                  <Text style={styles.crumbChipText}>{part}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {step === 'program' ? (
            <>
              <TeacherOmrRosterUpload onLoad={setRoster} />
              <Text style={styles.sectionLabel}>Assigned OMR programs</Text>
              {loadError ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>Could not load papers</Text>
                  <Text style={styles.emptySub}>{loadError}</Text>
                  <Pressable style={styles.secondaryBtn} onPress={() => void load()}>
                    <Text style={styles.secondaryBtnText}>Try again</Text>
                  </Pressable>
                </View>
              ) : products.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No OMR programs yet</Text>
                  <Text style={styles.emptySub}>
                    Only published OMR papers for programs licensed to your school appear here.
                    Super Admin must Confirm & Publish — Save Draft stays hidden. Pull to refresh.
                  </Text>
                  <Pressable style={styles.secondaryBtn} onPress={() => void load()}>
                    <Text style={styles.secondaryBtnText}>Refresh</Text>
                  </Pressable>
                </View>
              ) : (
                products.map((p) =>
                  renderChoice(
                    p.code,
                    p.name,
                    p.classes.length
                      ? `${p.classes.length} class${p.classes.length === 1 ? '' : 'es'}`
                      : 'Published papers',
                    'library-outline',
                    () => {
                      setProductCode(p.code);
                      setClassNumber(null);
                      setSection(null);
                      setAssessmentId(null);
                      setStep('class');
                    },
                  ),
                )
              )}
            </>
          ) : null}

          {step === 'class' ? (
            <>
              <Text style={styles.sectionLabel}>Class</Text>
              {classOptions.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No classes mapped</Text>
                  <Text style={styles.emptySub}>
                    Your account does not have class slots for this program yet.
                  </Text>
                </View>
              ) : (
                classOptions.map((c) =>
                  renderChoice(c, `Class ${c}`, selectedProduct?.name || 'Program', 'people-outline', () => {
                    setClassNumber(c);
                    setSection(null);
                    setAssessmentId(null);
                    setStep('section');
                  }),
                )
              )}
            </>
          ) : null}

          {step === 'section' ? (
            <>
              <Text style={styles.sectionLabel}>Section</Text>
              {sectionOptions.map((s) =>
                renderChoice(s, `Section ${s}`, `Class ${classNumber}`, 'grid-outline', () => {
                  setSection(s);
                  setAssessmentId(null);
                  setStep('assessment');
                }),
              )}
            </>
          ) : null}

          {step === 'assessment' ? (
            <>
              <Text style={styles.sectionLabel}>Assessments</Text>
              {assessmentsLoading ? (
                <ActivityIndicator color={colors.accent} />
              ) : assessments.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No assessments published yet</Text>
                  <Text style={styles.emptySub}>
                    Super Admin must publish an OMR paper for this program and class. Your school must have that program licensed.
                  </Text>
                </View>
              ) : (
                <>
                  {assessments.map((a) =>
                    renderChoice(a.id, a.name, assessmentSubtitle(a), 'document-text-outline', () => {
                      setAssessmentId(a.id);
                      setSheets([]);
                      setStep('scan');
                    }),
                  )}
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => router.push('/teacher/omr-results')}
                  >
                    <Ionicons name="trophy-outline" size={18} color={colors.accent} />
                    <Text style={styles.secondaryBtnText}>View results</Text>
                  </Pressable>
                </>
              )}
            </>
          ) : null}

          {step === 'scan' && selectedAssessment ? (
            <>
              <View style={styles.detailsCard}>
                <Text style={styles.detailsTitle}>{selectedAssessment.name}</Text>
                <Text style={styles.detailsMeta}>
                  {[
                    selectedAssessment.examName,
                    selectedAssessment.subject,
                    selectedAssessment.stream,
                    selectedProduct?.name || selectedAssessment.productName || selectedAssessment.productCode,
                    `Class ${selectedAssessment.classNumber}`,
                    section ? `Sec ${section}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View style={styles.detailsGrid}>
                  <View style={styles.detailPill}>
                    <Text style={styles.detailPillText}>{selectedAssessment.totalQuestions} questions</Text>
                  </View>
                  <View style={styles.detailPill}>
                    <Text style={styles.detailPillText}>{selectedAssessment.totalMarks} marks</Text>
                  </View>
                  {formatExamDate(selectedAssessment.examDate) ? (
                    <View style={styles.detailPill}>
                      <Text style={styles.detailPillText}>{formatExamDate(selectedAssessment.examDate)}</Text>
                    </View>
                  ) : null}
                  {selectedAssessment.durationMinutes ? (
                    <View style={styles.detailPill}>
                      <Text style={styles.detailPillText}>{selectedAssessment.durationMinutes} min</Text>
                    </View>
                  ) : null}
                  <View style={styles.detailPill}>
                    <Text style={styles.detailPillText}>
                      {(selectedAssessment.questions || []).length
                        ? 'Answer key ready'
                        : 'No answer key yet'}
                    </Text>
                  </View>
                </View>
                {selectedAssessment.instructions ? (
                  <View style={styles.instructionsBox}>
                    <Text style={styles.instructionsLabel}>Instructions</Text>
                    <Text style={styles.instructionsText}>{selectedAssessment.instructions}</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.scanHero}>
                <View style={styles.scanOrb}>
                  <Ionicons name="camera-outline" size={32} color={colors.accent} />
                </View>
                <Text style={styles.scanTitle}>Scan OMR sheets</Text>
                <Text style={styles.scanSub}>
                  Use the camera for live capture, or upload a clear photo from your gallery
                  (full resolution works best). Then check roll / answers and submit to grade.
                </Text>
                <Pressable style={styles.primaryBtn} onPress={() => void openCamera()}>
                  <Ionicons name="camera" size={20} color="#0B1220" />
                  <Text style={styles.primaryBtnText}>
                    {sheets.length ? 'Capture next sheet' : 'Start camera scan'}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.secondaryBtn, { alignSelf: 'stretch', marginTop: 10 }]}
                  onPress={() => void uploadFromGallery()}
                  disabled={uploading}
                >
                  {uploading ? (
                    <ActivityIndicator color={colors.text} />
                  ) : (
                    <>
                      <Ionicons name="images-outline" size={18} color={colors.text} />
                      <Text style={styles.secondaryBtnText}>Select photos</Text>
                    </>
                  )}
                </Pressable>
              </View>

              <Text style={styles.sectionLabel}>
                Captured · {readySheetCount} ready
                {scanningCount ? ` · ${scanningCount} scanning` : ''}
                {failedCount ? ` · ${failedCount} failed` : ''}
              </Text>
              {capturedListRows.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptySub}>
                    No sheets yet. Start scan — each capture appears here with a save %, then check roll and answers in this list.
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={capturedListRows}
                  keyExtractor={(item) => item.key}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
                  renderItem={({ item: row }) => {
                    if (row.kind === 'processing' || row.kind === 'failed') {
                      const pct = Math.max(
                        0,
                        Math.min(
                          100,
                          Number(row.job.progress) || (row.kind === 'failed' ? 100 : 0),
                        ),
                      );
                      const finishing =
                        row.kind === 'processing' &&
                        pct >= 100 &&
                        ['COMPLETED', 'NEEDS_REVIEW'].includes(row.job.state);
                      const title =
                        row.kind === 'failed'
                          ? `Sheet ${row.sheetNumber} · Failed`
                          : finishing
                            ? `Sheet ${row.sheetNumber} · Opening…`
                            : `Sheet ${row.sheetNumber} · ${pct}% saved`;
                      const subtitle =
                        row.kind === 'failed'
                          ? row.job.error || row.job.stage || 'Processing failed — remove and rescan'
                          : finishing
                            ? 'Almost done — adding to Captured'
                            : row.job.stage || 'Saving & reading OMR…';
                      return (
                        <View style={styles.sheetBlock}>
                          <View style={styles.sheetRow}>
                            <Image source={{ uri: row.job.uri }} style={[styles.thumb, { opacity: 0.75 }]} />
                            <View style={styles.sheetMeta}>
                              <Text style={styles.sheetTitle}>{title}</Text>
                              <Text style={[styles.sheetSub, row.kind === 'failed' && { color: colors.danger }]}>
                                {subtitle}
                              </Text>
                              {row.kind === 'processing' ? (
                                <>
                                  <View style={styles.progressTrack}>
                                    <View style={[styles.progressFill, { width: `${pct}%` }]} />
                                  </View>
                                  <Text style={[styles.sheetSub, { fontWeight: '700', color: colors.accent }]}>
                                    {finishing ? 'Done' : `${pct}%`}
                                  </Text>
                                  {!finishing ? (
                                    <ActivityIndicator
                                      style={{ alignSelf: 'flex-start', marginTop: 2 }}
                                      color={colors.accent}
                                    />
                                  ) : null}
                                </>
                              ) : null}
                            </View>
                          </View>
                          <View style={styles.sheetActions}>
                            <Pressable onPress={() => removeQueueJob(row.job.uri)}>
                              <Text style={styles.dangerText}>Remove</Text>
                            </Pressable>
                          </View>
                        </View>
                      );
                    }

                    const item = row.sheet;
                    const marked = answeredCount(item.answers, totalQuestions);
                    // Blank count (paper total − answered) — these read as
                    // unmarked, not as ambiguous. Genuinely ambiguous reads
                    // are a separate, engine-reported signal: scanResult.uncertain.
                    const blankCount = Math.max(0, totalQuestions - marked);
                    // A photo-quality issue (fold, shadow) plus a sizeable gap in an
                    // otherwise-mostly-filled sheet usually means real marks were
                    // missed reading the sheet, not that the student left them blank —
                    // flag it so the teacher checks before trusting the read.
                    const qualityWarning = (item.scanResult.warnings || []).find((w) =>
                      /possible-fold|uneven-shadow|image-may-be-blurry/.test(w),
                    );
                    const showGapWarning =
                      blankCount >= 5 && blankCount / totalQuestions >= 0.1 && marked > 0;
                    const assessmentProgram = selectedProduct?.name || selectedAssessment?.productName || null;
                    const detectedProgramHeader =
                      item.scanResult.detectedProgram?.trim() || item.detectedProgram?.trim() || null;
                    const detectedTestHeader =
                      item.scanResult.detectedTestName?.trim() || item.detectedTestName?.trim() || null;
                    const programMismatch =
                      Boolean(item.scanResult.programMismatch) ||
                      (!!detectedProgramHeader &&
                        !!selectedAssessment?.program &&
                        detectedProgramHeader.toLowerCase() !==
                          selectedAssessment.program.toLowerCase());
                    const testNameMismatch = sheetTestNameMismatch(
                      item.scanResult,
                      selectedAssessment?.testName,
                    );
                    const rosterMatches = (roster?.students || []).filter(student => omrRollKey(student.rollNumber) === omrRollKey(item.rollNumber)
                      && student.classNumber === selectedAssessment?.classNumber);
                    const sectionMatches = section ? rosterMatches.filter(student => student.section === section.toUpperCase()) : rosterMatches;
                    const nameMatches = sectionMatches.length ? sectionMatches : rosterMatches.filter(student => !student.section);
                    const pending = pendingDecisions(item.scanResult, item.answers);
                    const pendingQs = new Set(pending.map((p) => p.question));
                    const correctedUri = resolveMediaUrl(item.scanResult.correctedImageUrl || '');
                    const studentName = nameMatches.length === 1 ? nameMatches[0].studentName
                      : item.scanResult.studentNameSource === 'account' ? item.scanResult.studentName : undefined;
                    return (
                      <View style={styles.sheetBlock}>
                        <View style={styles.sheetRow}>
                          <Image source={{ uri: item.uri }} style={styles.thumb} />
                          <View style={styles.sheetMeta}>
                            <Text style={styles.sheetTitle}>Sheet {row.sheetNumber}</Text>
                            <Text style={styles.sheetSub}>{omrStudentLabel({ rollNumber: item.rollNumber, studentName })}</Text>
                            <Text
                              style={[styles.sheetSub, showGapWarning && { color: colors.danger }]}
                            >
                              {new Date(item.capturedAt).toLocaleTimeString()} · {marked} answers
                              read
                              {totalQuestions ? ` (paper: ${totalQuestions} Q)` : ''}
                              {marked === 0 ? ' · nothing detected — retake or mark manually' : ''}
                            </Text>
                            {item.scanResult.rollNumberDigits?.length ? (
                              <RollDigitStrip
                                digits={item.scanResult.rollNumberDigits}
                                expectedLength={selectedAssessment?.rollNumberLength}
                                value={item.rollNumber}
                                onChange={(next, complete) =>
                                  updateSheet(item.id, {
                                    rollNumber: next,
                                    scanResult: complete
                                      ? withEditedRoll(item.scanResult, next)
                                      : { ...item.scanResult, rollNumber: next, rollNumberComplete: false },
                                  })
                                }
                                colors={colors}
                                isDark={isDark}
                              />
                            ) : (
                              <TextInput
                                style={styles.rollInput}
                                value={item.rollNumber}
                                onChangeText={(text) =>
                                  updateSheet(item.id, {
                                    rollNumber: text,
                                    scanResult: withEditedRoll(item.scanResult, text),
                                  })
                                }
                                placeholder="Roll number"
                                placeholderTextColor={colors.textMuted}
                                autoCapitalize="characters"
                                autoCorrect={false}
                              />
                            )}
                            {correctedUri && item.scanResult.rollRegion ? (
                              <RollBoxPreview uri={correctedUri} region={item.scanResult.rollRegion} textColor={colors.textMuted} />
                            ) : null}
                          </View>
                        </View>

                        <View style={styles.detailsGrid}>
                          <View style={styles.detailPill}>
                            <Text style={styles.detailPillText}>
                              {item.program ? `Program: ${item.program}` : 'Program: not detected'}
                            </Text>
                          </View>
                          <View style={styles.detailPill}>
                            <Text style={styles.detailPillText}>
                              {item.testName ? `Test: ${item.testName}` : 'Test: not detected'}
                            </Text>
                          </View>
                          {rollNeedsManualCheck(item) ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.danger }]}>
                                {(() => {
                                  const positions = rollProblemPositions(
                                    item.scanResult.rollNumberDigits,
                                    selectedAssessment?.rollNumberLength,
                                  );
                                  return positions.length
                                    ? `Check digit${positions.length > 1 ? 's' : ''} ${positions.join(', ')} — unclear`
                                    : 'Roll number unclear — please check';
                                })()}
                              </Text>
                            </View>
                          ) : null}
                          {item.scanResult.manuallyVerified ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.accent }]}>
                                ✓ Teacher-verified
                              </Text>
                            </View>
                          ) : typeof item.scanResult.scanConfidence === 'number' ? (
                            <View style={styles.detailPill}>
                              <Text style={styles.detailPillText}>
                                Automated read complete
                              </Text>
                            </View>
                          ) : null}
                          {pending.length ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.danger }]}>
                                {pendingDecisionText(pending)}
                              </Text>
                            </View>
                          ) : null}
                          {item.scanResult.studentFound === false ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.danger }]}>
                                Student not found
                              </Text>
                            </View>
                          ) : null}
                          {showGapWarning ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.danger }]}>
                                {blankCount} question{blankCount === 1 ? '' : 's'} read blank —
                                check the sheet if they were actually answered
                              </Text>
                            </View>
                          ) : null}
                          {qualityWarning ? (
                            <View style={styles.detailPill}>
                              <Text style={[styles.detailPillText, { color: colors.danger }]}>
                                {qualityWarning === 'possible-fold'
                                  ? 'Sheet may be folded — flatten and rescan if answers look off'
                                  : qualityWarning === 'uneven-shadow'
                                    ? 'Uneven lighting/shadow — retake with even light if answers look off'
                                    : 'Photo may be blurry — retake if answers look off'}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {programMismatch || testNameMismatch ? (
                          <View style={styles.instructionsBox}>
                            <Text style={[styles.instructionsText, { color: isDark ? '#FFFFFF' : colors.text }]}>
                              {programMismatch
                                ? `Scanned Program "${detectedProgramHeader}" doesn't match the selected paper${
                                    selectedAssessment?.program ? ` (${selectedAssessment.program})` : ''
                                  }${assessmentProgram ? ` — ${assessmentProgram}` : ''}. `
                                : ''}
                              {testNameMismatch
                                ? `Scanned Test Name "${detectedTestHeader}" doesn't match the selected paper${
                                    selectedAssessment?.testName ? ` (${selectedAssessment.testName})` : ''
                                  }. You can still submit after reviewing.`
                                : ''}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.sheetActions}>
                          <Pressable
                            style={[styles.miniBtn, item.editingAnswers && styles.miniBtnActive]}
                            onPress={() =>
                              updateSheet(item.id, { editingAnswers: !item.editingAnswers })
                            }
                          >
                            <Ionicons
                              name="grid-outline"
                              size={14}
                              color={item.editingAnswers ? colors.accent : colors.text}
                            />
                            <Text style={styles.miniBtnText}>
                              {item.editingAnswers ? 'Hide answers' : 'Mark answers'}
                            </Text>
                          </Pressable>
                          <Pressable onPress={() => removeSheet(item.id)}>
                            <Text style={styles.dangerText}>Remove</Text>
                          </Pressable>
                        </View>

                        {item.editingAnswers ? (
                          <View style={styles.answerGrid}>
                            {questionNumbers.map((q) => {
                              const selected = item.answers[String(q)] || [];
                              return (
                                <View key={`${item.id}-q-${q}`} style={styles.answerRow}>
                                  <Text style={[styles.qNum, pendingQs.has(q) && { color: colors.danger, fontWeight: '800' }]}>
                                    Q{q}
                                  </Text>
                                  <View style={styles.optionRow}>
                                    {OMR_OPTIONS.map((opt) => {
                                      const on = selected.includes(opt);
                                      return (
                                        <Pressable
                                          key={opt}
                                          style={[styles.optionChip, on && styles.optionChipOn]}
                                          onPress={() => toggleAnswer(item.id, q, opt)}
                                        >
                                          <Text
                                            style={[
                                              styles.optionChipText,
                                              on && styles.optionChipTextOn,
                                            ]}
                                          >
                                            {opt}
                                          </Text>
                                        </Pressable>
                                      );
                                    })}
                                  </View>
                                  {pendingQs.has(q) ? (
                                    <Text
                                      style={{ width: 58, marginLeft: 6, fontSize: 11, fontWeight: '700', color: colors.danger }}
                                      accessibilityLabel={`Question ${q} needs your decision`}
                                    >
                                      {(() => {
                                        const hint = pending.find((p) => p.question === q)?.suggested;
                                        return hint ? `maybe ${hint}` : 'check';
                                      })()}
                                    </Text>
                                  ) : null}
                                </View>
                              );
                            })}
                          </View>
                        ) : null}
                      </View>
                    );
                  }}
                />
              )}

              <View style={styles.actions}>
                <Pressable style={[styles.secondaryBtn, { flex: 1 }]} onPress={() => void openCamera()}>
                  <Text style={styles.secondaryBtnText}>Camera</Text>
                </Pressable>
                <Pressable
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void uploadFromGallery()}
                  disabled={uploading}
                >
                  {uploading ? (
                    <ActivityIndicator color={colors.text} />
                  ) : (
                    <Text style={styles.secondaryBtnText}>Gallery</Text>
                  )}
                </Pressable>
                <Pressable
                  style={[styles.primaryBtn, { flex: 1.2, marginTop: 0 }]}
                  onPress={() => void submitSheets()}
                  disabled={submitting || sheets.length === 0}
                >
                  {submitting ? (
                    <View style={{ alignItems: 'center', gap: 4 }}>
                      <ActivityIndicator color="#0B1220" />
                      <Text style={[styles.primaryBtnText, { fontSize: 11 }]}>
                        {submitProgress
                          ? `${submitProgress.done}/${submitProgress.total}`
                          : 'Uploading…'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.primaryBtnText}>Submit & grade</Text>
                  )}
                </Pressable>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}

      <OmrDocumentScanner
        visible={cameraOpen}
        title={selectedAssessment?.name}
        onClose={() => setCameraOpen(false)}
        assessmentId={assessmentId || undefined}
        section={section || undefined}
        onScanned={handleScanned}
        existingScannedRolls={existingScannedRolls}
        capturedRollNumbers={capturedRollNumbers}
        onQueueChange={handleQueueChange}
        onBindQueueActions={bindQueueActions}
      />

      <RollConflictModal
        visible={Boolean(galleryRollConflict)}
        roll={galleryRollConflict?.roll || ''}
        alreadyOnServer={Boolean(galleryRollConflict?.alreadyOnServer)}
        onDiscard={() => finishGalleryRollConflict('discard')}
        onSaveRoll={(next) => finishGalleryRollConflict({ roll: next })}
      />

      <RollConflictModal
        visible={Boolean(submitRollConflict)}
        roll={submitRollConflict?.roll || ''}
        alreadyOnServer={Boolean(submitRollConflict?.alreadyOnServer)}
        onDiscard={() => finishSubmitRollConflict('discard')}
        onSaveRoll={(next) => finishSubmitRollConflict({ roll: next })}
      />

      <Modal
        visible={pendingGalleryUris.length > 0 && !galleryRollConflict}
        animationType="slide"
        transparent
        onRequestClose={cancelPendingGallery}
      >
        <View style={styles.galleryModalBackdrop}>
          <View style={styles.galleryModalCard}>
            <Text style={styles.galleryModalTitle}>
              {pendingGalleryUris.length} photo{pendingGalleryUris.length === 1 ? '' : 's'} selected
            </Text>
            <Text style={styles.galleryModalSub}>
              Use the original camera photo (not WhatsApp). Keep all 4 black corner squares
              in frame, sheet flat and bright — then tap OK to scan.
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.galleryThumbRow}
            >
              {pendingGalleryUris.map((uri) => (
                <View key={uri} style={styles.galleryThumbWrap}>
                  <Image source={{ uri }} style={styles.galleryThumb} />
                  <Pressable
                    style={styles.galleryThumbRemove}
                    onPress={() => removePendingUri(uri)}
                    disabled={uploading}
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={22} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            {uploading && uploadProgress ? (
              <Text style={styles.galleryModalSub}>
                Scanning {uploadProgress.done}/{uploadProgress.total}…
              </Text>
            ) : null}
            <View style={styles.galleryModalActions}>
              <Pressable
                style={[styles.secondaryBtn, { flex: 1 }]}
                onPress={cancelPendingGallery}
                disabled={uploading}
              >
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.primaryBtn,
                  { flex: 1, marginTop: 0, opacity: pendingGalleryUris.length && !uploading ? 1 : 0.5 },
                ]}
                onPress={() => void confirmPendingGallery()}
                disabled={uploading || pendingGalleryUris.length === 0}
              >
                {uploading ? (
                  <ActivityIndicator color="#0B1220" />
                ) : (
                  <Text style={styles.primaryBtnText}>OK</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
