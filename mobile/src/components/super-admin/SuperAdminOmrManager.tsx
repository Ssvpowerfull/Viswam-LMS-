import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SaButton, SaDateField, SaField, SectionTitle } from '@/src/components/super-admin/form-ui';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import {
  fetchProducts,
  getProductCatalogTags,
  getSubjectsForClass,
  type Product,
} from '@/src/lib/super-admin/products';
import {
  CBA_EXAM_NAMES,
  isCbaOmrProgramme,
  normalizeCbaExamName,
  OMR_PROGRAM_LABELS,
  OMR_TEST_NAME_LABELS,
  withCbaProgramme,
  saCreateOmrAssessment,
  saDeleteOmrAssessment,
  saGetOmrSchoolLeaderboard,
  saGetOmrStorageStats,
  saGetOmrTestReport,
  saReleaseAllOmrResults,
  saSetOmrRankRelease,
  saImportOmrAnswerKey,
  saListOmrAssessments,
  saListOmrAssignmentSchools,
  type OmrAssignmentSchool,
  saListOmrResults,
  saListOmrTestReports,
  saPurgeOmrSubmittedPhotos,
  saUpdateOmrAssessment,
  saUploadOmrQuestionPaper,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSchoolLeaderboardEntry,
  type OmrSheetResult,
  type OmrStorageStats,
  type OmrTestReport,
  type OmrTestReportGroup,
} from '@/src/lib/omr-api';
import { OmrSheetDetailModal } from '@/src/components/omr/OmrResultsViews';
import { OmrRosterManagement } from './OmrRosterManagement';
import { colors, radius, spacing } from '@/src/theme';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import { downloadOmrResultsCsv, subjectsFromResults } from '@/src/lib/omr-results-csv';
import { downloadOmrTestReportCsv } from '@/src/lib/omr-test-report-csv';
import {
  academicStreamLabel,
  buildOmrAssignmentOptions,
  isAcademicStreamCode,
  normalizeAcademicStream,
} from '@/src/lib/academic-streams';
import { isOpenAccessProduct, normalizeProductGroup } from '@/src/lib/product-groups';
import {
  buildOmrTestReportGroupsFromAssessments,
  listOmrStreamFoldersFromReportGroups,
  mergeOmrTestReportGroups,
  reportGroupsForStream,
} from '@/src/lib/omr-browse-folders';

function assignmentTagFromRow(row: OmrAssessment): string {
  if (isCbaOmrProgramme(row.productCode, row.productName)) {
    const subject = String(row.subject || '').trim();
    if (subject && !isAcademicStreamCode(subject) && !/^(cba|general)$/i.test(subject)) return subject;
    return 'English';
  }
  const stream = normalizeAcademicStream(row.stream);
  if (stream && isAcademicStreamCode(stream)) return stream;
  return '';
}

function cbaSubjectChoices(product: Product | null, classNumber: string): { value: string; label: string }[] {
  const names = new Set<string>();
  for (const raw of [...getSubjectsForClass(product, classNumber), ...getProductCatalogTags(product)]) {
    const name = String(raw || '').trim();
    if (!name || isAcademicStreamCode(name)) continue;
    names.add(name);
  }
  if (![...names].some((name) => name.toLowerCase() === 'english')) names.add('English');
  return [...names].map((name) => ({ value: name, label: name }));
}

const ANSWER_KEY_CSV_TEMPLATE = `Subject,Question,Answer,Marks,Negative
Math,1,A,4,1
Math,2,B,4,1
Physics,3,C,4,1
Physics,4,D,4,1
Chemistry,5,A|B,4,1
`;

type Mode = 'list' | 'create' | 'detail' | 'results' | 'reports' | 'report';

/** "All schools" sentinel for the cross-school test report filter. */
const ALL_SCHOOLS = 'all';

type AnswerKeyOption = {
  id: string;
  label: string;
  questions: OmrQuestion[];
};

type EditDraft = {
  number: number;
  subject: string;
  answer: string;
  marks: string;
  negativeMarks: string;
};

function normalizeChoice(value: string): string {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function normalizeAnswerList(raw: string): string[] {
  return [
    ...new Set(
      String(raw || '')
        .split(/[,|/]/)
        .map(normalizeChoice)
        .filter(Boolean),
    ),
  ].sort();
}

/** Client-side CSV parse — supports Subject,Question,Answer,Marks,Negative. */
function parseAnswerKeyCsvClient(text: string): OmrQuestion[] {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const rows: OmrQuestion[] = [];
  let colMap: {
    subject: number;
    number: number;
    answer: number;
    marks: number;
    negative: number;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (!parts.length) continue;

    if (i === 0 && /question/i.test(line) && /answer/i.test(line)) {
      const lower = parts.map((p) => p.toLowerCase());
      colMap = {
        subject: lower.findIndex((p) => /subject/.test(p)),
        number: lower.findIndex((p) => /question|q\.?\s*no|qnum|number/.test(p)),
        answer: lower.findIndex((p) => /answer|key|correct/.test(p)),
        marks: lower.findIndex((p) => /^marks?$|positive|pos/.test(p) && !/neg/.test(p)),
        negative: lower.findIndex((p) => /neg/.test(p)),
      };
      if (colMap.number < 0) colMap.number = 0;
      if (colMap.answer < 0) colMap.answer = 1;
      continue;
    }

    let number: number;
    let answerRaw: string | undefined;
    let marksRaw: string | undefined;
    let negRaw: string | undefined;
    let subject: string | undefined;

    if (colMap) {
      number = parseInt(parts[colMap.number], 10);
      answerRaw = parts[colMap.answer];
      marksRaw = colMap.marks >= 0 ? parts[colMap.marks] : undefined;
      negRaw = colMap.negative >= 0 ? parts[colMap.negative] : undefined;
      subject = colMap.subject >= 0 ? parts[colMap.subject] : undefined;
    } else if (
      /^[A-Za-z]/.test(parts[0]) &&
      parts.length >= 3 &&
      Number.isFinite(parseInt(parts[1], 10))
    ) {
      subject = parts[0];
      number = parseInt(parts[1], 10);
      answerRaw = parts[2];
      marksRaw = parts[3];
      negRaw = parts[4];
    } else {
      number = parseInt(parts[0], 10);
      answerRaw = parts[1];
      marksRaw = parts[2];
      negRaw = parts[3];
    }

    if (!Number.isFinite(number) || number < 1) continue;
    const correctAnswers = normalizeAnswerList(answerRaw || '');
    if (!correctAnswers.length) continue;
    const marks = marksRaw != null && marksRaw !== '' ? Number(marksRaw) : 1;
    const negativeMarks = negRaw != null && negRaw !== '' ? Number(negRaw) : 0;
    rows.push({
      number,
      subject: subject ? String(subject).trim() : undefined,
      correctAnswers,
      marks: Number.isFinite(marks) ? marks : 1,
      negativeMarks: Number.isFinite(negativeMarks) ? Math.max(0, negativeMarks) : 0,
    });
  }
  return rows.sort((a, b) => a.number - b.number);
}

function questionsToCsv(questions: OmrQuestion[]): string {
  const header = 'Subject,Question,Answer,Marks,Negative';
  const body = questions
    .map(
      (q) =>
        `${q.subject || ''},${q.number},${(q.correctAnswers || []).join('|')},${q.marks},${q.negativeMarks || 0}`,
    )
    .join('\n');
  return `${header}\n${body}`;
}

export function SuperAdminOmrManager() {
  const [mode, setMode] = useState<Mode>('list');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<OmrAssessment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);
  const [resultsDownloading, setResultsDownloading] = useState(false);
  const [resultsView, setResultsView] = useState<'all' | 'bySchool'>('all');
  const [schoolLeaderboard, setSchoolLeaderboard] = useState<OmrSchoolLeaderboardEntry[]>([]);
  const [schoolBoardLoading, setSchoolBoardLoading] = useState(false);
  const [schoolBoardLoaded, setSchoolBoardLoaded] = useState(false);
  const [reportGroups, setReportGroups] = useState<OmrTestReportGroup[]>([]);
  const [reportStream, setReportStream] = useState<string | null>(null);
  const [reportGroup, setReportGroup] = useState<OmrTestReportGroup | null>(null);
  const [report, setReport] = useState<OmrTestReport | null>(null);
  const [reportSchool, setReportSchool] = useState<string>(ALL_SCHOOLS);
  const [reportDownloading, setReportDownloading] = useState(false);
  const [releasingRank, setReleasingRank] = useState<'' | 'state' | 'national'>('');
  const [releasingAll, setReleasingAll] = useState(false);
  const [assignmentSchools, setAssignmentSchools] = useState<OmrAssignmentSchool[]>([]);
  const [assignmentSchoolsLoading, setAssignmentSchoolsLoading] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [purgingStorage, setPurgingStorage] = useState(false);
  const [omrStorage, setOmrStorage] = useState<OmrStorageStats | null>(null);
  /** Expo DocumentPicker rejects if a second pick starts while one is open. */
  const pickingRef = useRef(false);

  const [name, setName] = useState('');
  const [examName, setExamName] = useState('');
  const [program, setProgram] = useState('');
  const [testName, setTestName] = useState('');
  const [productCode, setProductCode] = useState('');
  const [assignmentTag, setAssignmentTag] = useState('');
  const [classNumber, setClassNumber] = useState('');
  const [examDate, setExamDate] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [totalQuestions, setTotalQuestions] = useState('50');
  const [totalMarks, setTotalMarks] = useState('50');
  const [rollNumberLength, setRollNumberLength] = useState('10');
  const [rollNumberAlignment, setRollNumberAlignment] = useState<'left' | 'right'>('left');
  const [questions, setQuestions] = useState<OmrQuestion[]>([]);
  const [keyOptions, setKeyOptions] = useState<AnswerKeyOption[]>([]);
  const [selectedKeyId, setSelectedKeyId] = useState('');
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [pendingPaper, setPendingPaper] = useState<{
    uri: string;
    name: string;
    mimeType?: string;
  } | null>(null);

  const selectedProgramLabel = useMemo(() => {
    const product = products.find((p) => p.code === productCode);
    return product?.name || productCode || 'the selected program';
  }, [products, productCode]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode) || null,
    [products, productCode],
  );
  const cbaProgramme = isCbaOmrProgramme(productCode, selectedProduct?.name);

  useEffect(() => {
    if (!cbaProgramme) return;
    if (!assignmentTag || isAcademicStreamCode(assignmentTag)) setAssignmentTag('English');
  }, [cbaProgramme, assignmentTag]);

  const cbaSubjects = useMemo(
    () => cbaSubjectChoices(selectedProduct, classNumber),
    [selectedProduct, classNumber],
  );

  const assignmentOptions = useMemo(() => {
    if (cbaProgramme) return [];
    const catalog = [
      ...getSubjectsForClass(selectedProduct, classNumber),
      ...getProductCatalogTags(selectedProduct),
    ];
    const opts = buildOmrAssignmentOptions(catalog, {
      includeStreamFallback: true,
    });
    const tag = assignmentTag.trim();
    if (tag && isAcademicStreamCode(tag) && !opts.some((o) => o.value.toLowerCase() === tag.toLowerCase())) {
      opts.push({
        value: normalizeAcademicStream(tag),
        label: academicStreamLabel(tag),
        kind: 'stream',
      });
    }
    return opts;
  }, [cbaProgramme, selectedProduct, classNumber, assignmentTag]);

  const assignmentLabel = (value: string) => {
    const hit = assignmentOptions.find((o) => o.value === value);
    if (hit) return hit.label;
    return isAcademicStreamCode(value) ? academicStreamLabel(value) : value;
  };

  useEffect(() => {
    if ((mode !== 'create' && mode !== 'detail') || !productCode) {
      setAssignmentSchools([]);
      return;
    }
    const tag = assignmentTag.trim();
    const streamCode = !cbaProgramme && isAcademicStreamCode(tag) ? normalizeAcademicStream(tag) : '';
    const subject = cbaProgramme
      ? isAcademicStreamCode(tag) || !tag
        ? 'English'
        : tag
      : tag;
    let cancelled = false;
    setAssignmentSchoolsLoading(true);
    void saListOmrAssignmentSchools({
      productCode,
      productName: selectedProduct?.name,
      classNumber: classNumber.trim(),
      stream: streamCode,
      subject,
    })
      .then((rows) => {
        if (!cancelled) setAssignmentSchools(rows);
      })
      .catch(() => {
        if (!cancelled) setAssignmentSchools([]);
      })
      .finally(() => {
        if (!cancelled) setAssignmentSchoolsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, productCode, assignmentTag, classNumber, cbaProgramme, selectedProduct?.name]);

  const visibleAssignmentSchools = useMemo(() => {
    const query = schoolSearch.trim().toLowerCase();
    if (!query) return assignmentSchools;
    return assignmentSchools.filter((school) =>
      [school.schoolName, school.schoolCode, school.email, school.contactPerson]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [assignmentSchools, schoolSearch]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editDraft) {
        setEditDraft(null);
        return true;
      }
      if (detailSheet) {
        setDetailSheet(null);
        return true;
      }
      if (mode === 'report') {
        setMode('reports');
        return true;
      }
      if (mode === 'reports' && reportStream) {
        setReportStream(null);
        return true;
      }
      if (mode === 'create' || mode === 'detail' || mode === 'results' || mode === 'reports') {
        setMode('list');
        setSelected(null);
        setPendingPaper(null);
        setResults([]);
        setDetailSheet(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [detailSheet, editDraft, mode, reportStream]);

  const [loadError, setLoadError] = useState('');
  const [productsError, setProductsError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [list, prods, storage] = await Promise.all([
        saListOmrAssessments(),
        // the OMR list still loads; the product picker says products failed instead of "No products available" (HUI-096)
        fetchProducts({ strict: true }).then(
          (rows) => {
            setProductsError('');
            return rows;
          },
          (err: unknown) => {
            setProductsError(loadErrorMessage(err, 'products'));
            return [] as Product[];
          },
        ),
        saGetOmrStorageStats().catch(() => null),
      ]);
      setRows(list);
      setProducts(withCbaProgramme(prods));
      setOmrStorage(storage);
      if (!productCode && withCbaProgramme(prods)[0]?.code) setProductCode(withCbaProgramme(prods)[0].code);
    } catch (e) {
      setLoadError(loadErrorMessage(e, 'OMR assessments'));
    } finally {
      setLoading(false);
    }
  }, [productCode]);

  const purgeSubmittedPhotos = useCallback(() => {
    const sheets = omrStorage?.submittedSheetsWithPhotos ?? 0;
    const gb = omrStorage?.totalGb ?? 0;
    Alert.alert(
      'Delete submitted OMR photos?',
      `Delete scan photos for ${sheets} submitted/graded sheet(s)?\n\nOMR storage now: ${gb} GB.\nScores and answers stay. Live scan / verify photos are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setPurgingStorage(true);
              try {
                const result = await saPurgeOmrSubmittedPhotos();
                setOmrStorage((prev) =>
                  prev
                    ? {
                        ...prev,
                        totalGb: result.totalGb,
                        sheetsGb: result.sheetsGb,
                        correctedGb: result.correctedGb,
                        rawReviewGb: result.rawReviewGb,
                        submittedSheetsWithPhotos: 0,
                      }
                    : prev,
                );
                const refreshed = await saGetOmrStorageStats().catch(() => null);
                if (refreshed) setOmrStorage(refreshed);
                Alert.alert(
                  'Done',
                  `Removed ${result.deletedFiles} file(s) from ${result.clearedSheets} sheet(s)${
                    result.skippedProtected
                      ? `. Skipped ${result.skippedProtected} in-progress.`
                      : ''
                  } Storage now ${result.totalGb} GB.`,
                );
              } catch (e) {
                Alert.alert('Error', e instanceof Error ? e.message : 'Delete failed');
              } finally {
                setPurgingStorage(false);
              }
            })();
          },
        },
      ],
    );
  }, [omrStorage]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyQuestions = (next: OmrQuestion[], keyLabel: string) => {
    const id = `key-${Date.now()}`;
    const option: AnswerKeyOption = { id, label: keyLabel, questions: next };
    setKeyOptions((prev) => {
      const withoutDup = prev.filter((k) => k.label !== keyLabel);
      return [...withoutDup, option];
    });
    setSelectedKeyId(id);
    setQuestions(next);
    setTotalQuestions(String(next.length || 1));
    const sum = next.reduce((s, q) => s + (Number(q.marks) || 0), 0);
    if (sum > 0) setTotalMarks(String(sum));
  };

  const resetForm = () => {
    setName('');
    setExamName('');
    setProgram('');
    setTestName('');
    setAssignmentTag('');
    setClassNumber('');
    setExamDate('');
    setDurationMinutes('30');
    setTotalQuestions('50');
    setTotalMarks('50');
    setRollNumberLength('10');
    setRollNumberAlignment('left');
    setQuestions([]);
    setKeyOptions([]);
    setSelectedKeyId('');
    setSelected(null);
    setEditDraft(null);
    setPendingPaper(null);
    setSchoolSearch('');
  };

  const openCreate = () => {
    resetForm();
    setMode('create');
  };

  const openDetail = (row: OmrAssessment) => {
    setPendingPaper(null);
    setSelected(row);
    setName(row.name);
    setExamName(
      isCbaOmrProgramme(row.productCode, row.productName)
        ? normalizeCbaExamName(row.examName) || 'Mid-Term'
        : row.examName || '',
    );
    setProgram(row.program || '');
    setTestName(row.testName || '');
    setProductCode(row.productCode);
    setAssignmentTag(assignmentTagFromRow(row));
    setClassNumber(row.classNumber);
    setExamDate(row.examDate ? String(row.examDate).slice(0, 10) : '');
    setDurationMinutes(String(row.durationMinutes || 30));
    setTotalQuestions(String(row.totalQuestions));
    setTotalMarks(String(row.totalMarks));
    setRollNumberLength(String(row.rollNumberLength || 10));
    setRollNumberAlignment(row.rollNumberAlignment === 'right' ? 'right' : 'left');
    const qs = row.questions || [];
    setQuestions(qs);
    if (qs.length) {
      const id = `existing-${row.id}`;
      setKeyOptions([{ id, label: `Saved key (${qs.length} Q)`, questions: qs }]);
      setSelectedKeyId(id);
    } else {
      setKeyOptions([]);
      setSelectedKeyId('');
    }
    setSchoolSearch('');
    setMode('detail');
  };

  const buildBody = (publish: boolean) => {
    const product = products.find((p) => p.code === productCode);
    const tag = assignmentTag.trim();
    const streamCode = isAcademicStreamCode(tag) ? normalizeAcademicStream(tag) : '';
    const cbaSubject = cbaProgramme ? (isAcademicStreamCode(tag) || !tag ? 'English' : tag) : '';
    // No invented key: without one the paper saves as a draft and the server refuses to publish it.
    const qs = questions;
    return {
      name: name.trim(),
      examName: (cbaProgramme ? normalizeCbaExamName(examName) : examName.trim()) || undefined,
      program: program.trim() || undefined,
      testName: testName.trim() || undefined,
      stream: cbaProgramme ? '' : streamCode || '',
      productCode,
      productName: product?.name,
      classNumber: classNumber.trim(),
      subject: cbaProgramme ? cbaSubject : tag || 'General',
      examDate: examDate.trim() || undefined,
      durationMinutes: Number(durationMinutes) || 30,
      totalQuestions: qs.length || Number(totalQuestions) || 1,
      totalMarks: Number(totalMarks) || 0,
      rollNumberLength: Math.min(10, Math.max(2, Number(rollNumberLength) || 10)),
      rollNumberAlignment,
      questions: qs,
      answerKeyText: questionsToCsv(qs),
      publish,
    };
  };

  const save = async (publish: boolean) => {
    if (!name.trim() || !productCode.trim()) {
      Alert.alert('Missing fields', 'Title and program / product are required');
      return;
    }
    if (cbaProgramme && !normalizeCbaExamName(examName)) {
      Alert.alert('Missing exam', 'CBA papers must be Mid-Term or Final Term');
      return;
    }
    if (!cbaProgramme && !assignmentTag.trim()) {
      Alert.alert('Missing stream', 'Select a stream for this question paper');
      return;
    }
    if (!classNumber.trim()) {
      Alert.alert('Missing class', 'Class number is required');
      return;
    }
    setBusy(true);
    try {
      const body = buildBody(publish);
      let assessmentId = selected?.id || '';
      if (mode === 'create') {
        const created = await saCreateOmrAssessment(body);
        assessmentId = created.id;
      } else if (selected?.id) {
        await saUpdateOmrAssessment(selected.id, {
          ...body,
          status: publish ? 'published' : 'draft',
        });
        assessmentId = selected.id;
      }
      if (pendingPaper && assessmentId) {
        try {
          await saUploadOmrQuestionPaper(
            assessmentId,
            pendingPaper.uri,
            pendingPaper.name,
            pendingPaper.mimeType,
          );
          setPendingPaper(null);
        } catch (paperErr) {
          Alert.alert(
            'Saved, but paper upload failed',
            paperErr instanceof Error
              ? paperErr.message
              : 'Open the assessment to retry question paper upload',
          );
          await load();
          setMode('list');
          return;
        }
      }
      await load();
      setMode('list');
    } catch (e) {
      Alert.alert('Save failed', e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const remove = (row: OmrAssessment) => {
    Alert.alert('Delete assessment?', row.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await saDeleteOmrAssessment(row.id);
              await load();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  const pickDocument = async (options: DocumentPicker.DocumentPickerOptions) => {
    if (pickingRef.current || busy) return null;
    pickingRef.current = true;
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        ...options,
        multiple: false,
        copyToCacheDirectory: options.copyToCacheDirectory ?? true,
      });
      if (pick.canceled || !pick.assets?.[0]) return null;
      return pick.assets[0];
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/document picking in progress|already|await other/i.test(msg)) {
        return null;
      }
      throw e;
    } finally {
      pickingRef.current = false;
    }
  };

  const uploadPaper = async () => {
    if (busy || pickingRef.current) return;
    let asset: DocumentPicker.DocumentPickerAsset | null;
    try {
      asset = await pickDocument({
        type: ['application/pdf', 'image/*'],
      });
    } catch (e) {
      Alert.alert('Picker failed', e instanceof Error ? e.message : 'Could not open file picker');
      return;
    }
    if (!asset) return;

    if (!selected?.id) {
      setPendingPaper({
        uri: asset.uri,
        name: asset.name || 'paper.pdf',
        mimeType: asset.mimeType,
      });
      Alert.alert('Question paper ready', `${asset.name || 'File'} will upload when you save`);
      return;
    }

    setBusy(true);
    try {
      const updated = await saUploadOmrQuestionPaper(
        selected.id,
        asset.uri,
        asset.name || 'paper.pdf',
        asset.mimeType,
      );
      setSelected(updated);
      setPendingPaper(null);
      await load();
      Alert.alert('Uploaded', 'Question paper attached');
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Could not upload');
    } finally {
      setBusy(false);
    }
  };

  const downloadKeyTemplate = async () => {
    try {
      await saveCsvToDevice(
        'omr-answer-key-template.csv',
        ANSWER_KEY_CSV_TEMPLATE,
        'Download OMR answer key template',
        'share',
      );
    } catch (e) {
      Alert.alert(
        'Template download failed',
        e instanceof Error ? e.message : 'Could not save CSV template',
      );
    }
  };

  const uploadKeyCsv = async () => {
    if (busy || pickingRef.current) return;
    let asset: DocumentPicker.DocumentPickerAsset | null;
    try {
      asset = await pickDocument({
        type: ['text/csv', 'text/plain', '*/*'],
      });
    } catch (e) {
      Alert.alert('Picker failed', e instanceof Error ? e.message : 'Could not open file picker');
      return;
    }
    if (!asset) return;
    const fileName = asset.name || 'answer-key.csv';
    setBusy(true);
    try {
      const text = await FileSystem.readAsStringAsync(asset.uri);
      const parsed = parseAnswerKeyCsvClient(text);
      if (!parsed.length) {
        Alert.alert(
          'Empty key',
          'No valid rows found. Use CSV columns: Subject,Question,Answer,Marks,Negative',
        );
        return;
      }
      const withSubject = parsed.map((q) => ({
        ...q,
        subject: q.subject || assignmentTag.trim() || undefined,
      }));
      applyQuestions(withSubject, fileName);

      if (selected?.id) {
        try {
          const updated = await saImportOmrAnswerKey(selected.id, {
            fileUri: asset.uri,
            fileName,
          });
          setSelected(updated);
          if (updated.questions?.length) {
            applyQuestions(updated.questions, fileName);
          }
        } catch {
          // Local parse already applied — save will persist on Confirm/Draft.
        }
      }
      Alert.alert('Key loaded', `${withSubject.length} questions ready in Answer Key`);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : 'Could not read CSV');
    } finally {
      setBusy(false);
    }
  };

  const openResults = async (row: OmrAssessment) => {
    setSelected(row);
    setBusy(true);
    try {
      const data = await saListOmrResults(row.id);
      setResults(data);
      setResultsView('all');
      setSchoolLeaderboard([]);
      setSchoolBoardLoaded(false);
      setMode('results');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load results');
    } finally {
      setBusy(false);
    }
  };

  const openReports = async () => {
    setBusy(true);
    try {
      let list = rows;
      if (!list.length) {
        list = await saListOmrAssessments();
        setRows(list);
      }
      const localGroups = buildOmrTestReportGroupsFromAssessments(list);
      const apiGroups = await saListOmrTestReports().catch(() => [] as OmrTestReportGroup[]);
      setReportGroups(mergeOmrTestReportGroups(localGroups, apiGroups));
      setReportStream(null);
      setMode('reports');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load test reports');
    } finally {
      setBusy(false);
    }
  };

  /** Loads one consolidated cross-school report. School and state ranks are
   * always computed server-side over every school, so narrowing to one school
   * keeps its true state-wide standing. */
  const openReport = async (group: OmrTestReportGroup, schoolAdminId = ALL_SCHOOLS) => {
    setBusy(true);
    try {
      const data = await saGetOmrTestReport(
        group,
        schoolAdminId === ALL_SCHOOLS ? {} : { schoolAdminId },
      );
      setReportGroup(group);
      setReport(data);
      setReportSchool(schoolAdminId);
      setMode('report');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load test report');
    } finally {
      setBusy(false);
    }
  };

  const applyReleasedFlags = () => {
    const flags = { stateRankReleased: true, nationalRankReleased: true };
    setReportGroups((groups) => groups.map((group) => ({ ...group, ...flags })));
    setReportGroup((current) => (current ? { ...current, ...flags } : current));
    setReport((current) => (current ? { ...current, ...flags } : current));
  };

  const releaseAllResults = () => {
    if (releasingAll || releasingRank || reportGroups.length === 0) return;
    const count = reportGroups.length;
    Alert.alert(
      'Release All Results',
      `Release State and National ranks for all ${count} OMR test report${count === 1 ? '' : 's'}? Schools will see those ranks. School rank stays visible. You can still hold one report afterwards.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Release all',
          onPress: () => {
            void (async () => {
              setReleasingAll(true);
              try {
                await saReleaseAllOmrResults();
                applyReleasedFlags();
                Alert.alert('All results released', 'Schools can now see State and National ranks for every OMR test report.');
              } catch (e) {
                Alert.alert('Error', e instanceof Error ? e.message : 'Could not release all results');
              } finally {
                setReleasingAll(false);
              }
            })();
          },
        },
      ],
    );
  };

  const releaseRank = (scope: 'state' | 'national', released: boolean) => {
    if (!report?.key || releasingRank || releasingAll) return;
    const label = scope === 'state' ? 'State' : 'National';
    const action = released ? 'Release' : 'Hold';
    Alert.alert(
      `${action} ${label} Rank`,
      `${action} ${label} Rank for ${report.name || report.testName}? Schools ${released ? 'will see' : 'will stop seeing'} this rank. School rank stays visible.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action,
          onPress: () => {
            void (async () => {
              setReleasingRank(scope);
              try {
                const next = await saSetOmrRankRelease({ key: report.key, scope, released });
                setReport((current) => (current ? { ...current, ...next } : current));
                setReportGroup((current) => (current ? { ...current, ...next } : current));
                setReportGroups((groups) => groups.map((group) => (group.key === report.key ? { ...group, ...next } : group)));
              } catch (e) {
                Alert.alert('Error', e instanceof Error ? e.message : `Could not ${action.toLowerCase()} ${label} rank`);
              } finally {
                setReleasingRank('');
              }
            })();
          },
        },
      ],
    );
  };

  const downloadReportCsv = async () => {
    if (!report?.rows.length) return;
    setReportDownloading(true);
    try {
      await downloadOmrTestReportCsv(report);
      Alert.alert('CSV ready', 'Use the share sheet to save the file to Downloads or Files.');
    } catch (e) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Could not save the CSV.');
    } finally {
      setReportDownloading(false);
    }
  };

  const openSchoolLeaderboard = async () => {
    setResultsView('bySchool');
    if (schoolBoardLoaded || !selected) return;
    setSchoolBoardLoading(true);
    try {
      const data = await saGetOmrSchoolLeaderboard(selected.id);
      setSchoolLeaderboard(data.schools);
      setSchoolBoardLoaded(true);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load school leaderboard');
    } finally {
      setSchoolBoardLoading(false);
    }
  };

  const onSelectKey = (id: string) => {
    if (!id) return;
    setSelectedKeyId(id);
    const opt = keyOptions.find((k) => k.id === id);
    if (opt) {
      setQuestions(opt.questions);
      setTotalQuestions(String(opt.questions.length || 1));
    }
  };

  const openEditQuestion = (q: OmrQuestion) => {
    setEditDraft({
      number: q.number,
      subject: q.subject || '',
      answer: (q.correctAnswers || []).join('|'),
      marks: String(q.marks ?? 1),
      negativeMarks: String(q.negativeMarks ?? 0),
    });
  };

  const saveEditQuestion = () => {
    if (!editDraft) return;
    const answers = normalizeAnswerList(editDraft.answer);
    if (!answers.length) {
      Alert.alert('Invalid answer', 'Enter at least one answer (e.g. A or A|B)');
      return;
    }
    const marks = Number(editDraft.marks);
    const negativeMarks = Number(editDraft.negativeMarks);
    setQuestions((prev) => {
      const next = prev.map((q) =>
        q.number === editDraft.number
          ? {
              ...q,
              subject: editDraft.subject.trim() || undefined,
              correctAnswers: answers,
              marks: Number.isFinite(marks) ? marks : 1,
              negativeMarks: Number.isFinite(negativeMarks) ? Math.max(0, negativeMarks) : 0,
            }
          : q,
      );
      setKeyOptions((opts) =>
        opts.map((k) => (k.id === selectedKeyId ? { ...k, questions: next } : k)),
      );
      const sum = next.reduce((s, q) => s + (Number(q.marks) || 0), 0);
      if (sum > 0) setTotalMarks(String(sum));
      return next;
    });
    setEditDraft(null);
  };

  const formSubtitle = useMemo(() => {
    const qCount = questions.length || totalQuestions || 0;
    const status =
      mode === 'detail' && selected?.status === 'published' ? 'Published' : 'Draft';
    return `${qCount} questions · ${status}`;
  }, [mode, questions.length, selected?.status, totalQuestions]);

  const screenTitle =
    mode === 'list'
      ? 'OMR Assessments'
      : mode === 'results'
        ? 'OMR Assignments'
        : mode === 'reports'
          ? 'Test reports'
          : mode === 'report'
            ? report?.name || 'Test report'
            : mode === 'create'
              ? 'Create OMR paper'
              : name.trim() || 'Edit OMR paper';

  const screenSubtitle =
    mode === 'list'
      ? 'Create papers, upload answer keys; schools get program access'
      : mode === 'results'
        ? selected?.name || 'Results'
        : mode === 'reports'
          ? 'Subject-wise marks with school and national ranks'
          : mode === 'report'
            ? `${report?.testName || ''}${report?.program ? ` · ${report.program}` : ''} · Class ${report?.classNumber || '—'}`
            : formSubtitle;

  const screenBadge =
    mode === 'list'
      ? 'Programs'
      : mode === 'results'
        ? 'Results'
        : mode === 'reports' || mode === 'report'
          ? 'Reports'
          : mode === 'create'
            ? 'New'
            : selected?.status === 'published'
              ? 'Published'
              : 'Draft';

  return (
    <SuperAdminNativeScreen title={screenTitle} subtitle={screenSubtitle} badge={screenBadge}>
      {loading ? (
        <ActivityIndicator color={colors.navy} style={{ marginTop: 40 }} />
      ) : mode === 'list' ? (
        <View>
          <View style={styles.storageRow}>
            <Ionicons name="server-outline" size={18} color={colors.textMuted} />
            <Text style={styles.storageText}>
              OMR storage:{' '}
              <Text style={styles.storageBold}>
                {omrStorage ? `${omrStorage.totalGb} GB` : '—'}
              </Text>
              {omrStorage
                ? ` · ${omrStorage.submittedSheetsWithPhotos} submitted with photos`
                : ''}
            </Text>
          </View>
          <View style={{ height: 8 }} />
          <SaButton
            label={purgingStorage ? 'Deleting photos…' : 'Delete submitted photos'}
            variant="outline"
            onPress={purgeSubmittedPhotos}
            disabled={purgingStorage || !omrStorage || omrStorage.submittedSheetsWithPhotos <= 0}
          />
          <View style={{ height: 8 }} />
          <SaButton label="Create assessment" onPress={openCreate} />
          <View style={{ height: 8 }} />
          <SaButton label="Test reports" variant="outline" onPress={() => void openReports()} />
          <OmrRosterManagement />
          <View style={{ height: 12 }} />
          {productsError && !loadError ? (
            <LoadErrorView message={productsError} onRetry={() => void load()} />
          ) : null}
          {loadError ? (
            <LoadErrorView message={loadError} onRetry={() => void load()} />
          ) : rows.length === 0 ? (
            <Text style={styles.meta}>No OMR assessments yet. Create the first one for a program.</Text>
          ) : (
            rows.map((row) => (
              <Pressable key={row.id} style={styles.row} onPress={() => openDetail(row)}>
                <Text style={styles.cardTitle}>{row.name}</Text>
                <Text style={styles.meta}>
                  {row.productCode}
                  {row.stream
                    ? ` · ${academicStreamLabel(row.stream)}`
                    : row.subject
                      ? ` · ${row.subject}`
                      : ''}{' '}
                  · Class {row.classNumber}
                </Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{row.status.toUpperCase()}</Text>
                </View>
                <Text style={styles.meta}>
                  {row.totalQuestions} Q · {row.totalMarks} marks · Licensed schools
                  {row.examName ? ` · ${row.examName}` : ''}
                </Text>
                {row.program || row.testName ? (
                  <Text style={styles.meta}>
                    Sheet: {row.program || '—'} · {row.testName || '—'}
                  </Text>
                ) : null}
                <View style={styles.actions}>
                  <SaButton label="Results" variant="outline" onPress={() => void openResults(row)} />
                  <SaButton label="Delete" variant="outline" onPress={() => remove(row)} />
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : mode === 'results' ? (
        <View>
          <SaButton label="Back" variant="outline" onPress={() => setMode('list')} />
          <View style={{ height: 12 }} />
          <View style={styles.actions}>
            <SaButton
              label="All Results"
              variant={resultsView === 'all' ? 'primary' : 'outline'}
              onPress={() => setResultsView('all')}
            />
            <SaButton
              label="By School"
              variant={resultsView === 'bySchool' ? 'primary' : 'outline'}
              onPress={() => void openSchoolLeaderboard()}
            />
          </View>
          <View style={{ height: 12 }} />
          {resultsView === 'bySchool' ? (
            schoolBoardLoading ? (
              <ActivityIndicator color={colors.navy} style={{ marginTop: 20 }} />
            ) : schoolLeaderboard.length === 0 ? (
              <Text style={styles.meta}>No scanned sheets yet across any school for this assessment.</Text>
            ) : (
              schoolLeaderboard.map((s) => (
                <View key={s.schoolAdminId} style={styles.row}>
                  <Text style={styles.cardTitle}>
                    #{s.rank} · {s.schoolName}
                  </Text>
                  <Text style={styles.meta}>
                    {s.sheetsCount} sheet{s.sheetsCount === 1 ? '' : 's'} · Average {s.averagePercentage}%
                  </Text>
                  {s.topper ? (
                    <Text style={styles.meta}>
                      State #{s.rankState ?? '—'} ({s.state || 'Not set'}) · National #{s.rankNational ?? s.rank}{'\n'}Topper: {s.topper.studentName || (s.topper.rollNumber ? `Roll ${s.topper.rollNumber}` : 'Student')}
                      {s.topper.classNumber ? ` · Class ${s.topper.classNumber}` : ''}
                      {s.topper.section ? `-${s.topper.section}` : ''}
                      {s.topper.rollNumber ? ` · Roll ${s.topper.rollNumber}` : ''} ·{' '}
                      {s.topper.marksObtained}/{s.topper.totalMarks} · {s.topper.percentage}%
                    </Text>
                  ) : null}
                </View>
              ))
            )
          ) : results.length === 0 ? (
            <Text style={styles.meta}>No scanned sheets yet for this assessment.</Text>
          ) : (
            <>
              <SaButton
                label={
                  resultsDownloading
                    ? 'Saving…'
                    : isCbaOmrProgramme(selected?.productCode, selected?.productName)
                      ? 'Download response sheet'
                      : 'Download CSV (subject-wise)'
                }
                variant="outline"
                disabled={resultsDownloading}
                loading={resultsDownloading}
                onPress={() => {
                  void (async () => {
                    setResultsDownloading(true);
                    try {
                      await downloadOmrResultsCsv(results, {
                        assessmentName: selected?.name,
                        subjects: subjectsFromResults(
                          results,
                          selected?.questions?.map((q) => q.subject || '').filter(Boolean) ||
                            (selected?.subject ? [selected.subject] : []),
                        ),
                        resultFormat: isCbaOmrProgramme(selected?.productCode, selected?.productName)
                          ? 'responses'
                          : 'marks',
                        questionCount: selected?.totalQuestions,
                      });
                      Alert.alert('CSV ready', 'Use the share sheet to save the file to Downloads or Files.');
                    } catch (e) {
                      Alert.alert(
                        'Download failed',
                        e instanceof Error ? e.message : 'Could not save the CSV.',
                      );
                    } finally {
                      setResultsDownloading(false);
                    }
                  })();
                }}
              />
              <View style={{ height: 12 }} />
              {results.map((r) => (
              <Pressable key={r.id} style={styles.row} onPress={() => setDetailSheet(r)}>
                <Text style={styles.cardTitle}>
                  {r.studentName || r.rollNumber || 'Sheet'} · {r.percentage ?? 0}%
                </Text>
                <Text style={styles.meta}>
                  {r.schoolName || 'Unknown school'}
                  {r.classNumber ? ` · Class ${r.classNumber}` : ''}
                  {r.section ? `-${r.section}` : ''}
                  {r.rollNumber ? ` · Roll ${r.rollNumber}` : ''}
                </Text>
                <Text style={styles.meta}>
                  Marks {r.marksObtained ?? 0}/{r.totalMarks ?? 0} · Correct {r.correctCount ?? 0} ·
                  Wrong {r.wrongCount ?? 0} · Skip {r.skippedCount ?? 0}
                </Text>
                {Object.keys(r.subjectMarks || {}).length ? (
                  <Text style={styles.meta}>
                    {Object.entries(r.subjectMarks || {})
                      .map(([subject, m]) => `${subject} ${m.obtained}/${m.total}`)
                      .join(' · ')}
                  </Text>
                ) : null}
                <Text style={styles.meta}>
                  Rank sec {r.rankSection ?? '-'} · class {r.rankClass ?? '-'} · school{' '}
                  {r.rankSchool ?? '—'} · State #{r.rankState ?? '—'} · National #{r.rankNational ?? '—'} · {r.status}
                </Text>
                {r.programMismatch || r.testNameMismatch ? (
                  <Text style={[styles.meta, { color: colors.danger }]}>⚠ Program/Test name mismatch</Text>
                ) : null}
              </Pressable>
            ))}
            </>
          )}
          <OmrSheetDetailModal
            sheet={detailSheet}
            questions={selected?.questions || []}
            visible={!!detailSheet}
            onClose={() => setDetailSheet(null)}
          />
        </View>
      ) : mode === 'reports' ? (
        <View>
          <SaButton
            label={reportStream ? 'All streams' : 'Back'}
            variant="outline"
            onPress={() => {
              if (reportStream) setReportStream(null);
              else setMode('list');
            }}
          />
          <View style={{ height: 8 }} />
          <SaButton
            label={releasingAll ? 'Releasing…' : 'Release All Results'}
            disabled={releasingAll || Boolean(releasingRank) || reportGroups.length === 0}
            loading={releasingAll}
            onPress={releaseAllResults}
          />
          <View style={{ height: 12 }} />
          <Text style={styles.meta}>
            From your assignments only — {reportGroups.length} stream reports
          </Text>
          <View style={{ height: 12 }} />
          {busy ? (
            <ActivityIndicator color={colors.navy} style={{ marginTop: 20 }} />
          ) : reportGroups.length === 0 ? (
            <Text style={styles.meta}>
              No test reports yet. Create OMR assignments with a stream — each stream appears here.
            </Text>
          ) : !reportStream ? (
            listOmrStreamFoldersFromReportGroups(reportGroups).map((folder) => (
              <Pressable
                key={folder.stream}
                style={styles.row}
                onPress={() => setReportStream(folder.stream)}
              >
                <Text style={styles.cardTitle}>
                  {folder.stream === 'NO_STREAM'
                    ? 'No stream'
                    : academicStreamLabel(folder.stream)}
                </Text>
                <Text style={styles.meta}>
                  {folder.reportCount} report{folder.reportCount === 1 ? '' : 's'} ·{' '}
                  {folder.paperCount} assignment{folder.paperCount === 1 ? '' : 's'}
                  {folder.programs.length ? ` · ${folder.programs.join(', ')}` : ''}
                </Text>
              </Pressable>
            ))
          ) : (
            reportGroupsForStream(reportGroups, reportStream).map((group) => (
              <Pressable key={group.key} style={styles.row} onPress={() => void openReport(group)}>
                <Text style={styles.cardTitle}>{group.name}</Text>
                <Text style={styles.meta}>
                  {group.testName}
                  {group.program ? ` · ${group.program}` : ''} · Class {group.classNumber}
                  {group.stream ? ` · ${academicStreamLabel(group.stream)}` : ''}
                </Text>
                <Text style={styles.meta}>
                  {group.assessmentIds.length} assignment
                  {group.assessmentIds.length === 1 ? '' : 's'}
                  {group.subjects.length ? ` · ${group.subjects.join(' · ')}` : ''}
                </Text>
                <Text style={styles.meta}>
                  State rank: {group.stateRankReleased ? 'released' : 'held'} · National rank:{' '}
                  {group.nationalRankReleased ? 'released' : 'held'}
                </Text>
                {rows
                  .filter((r) => group.assessmentIds.includes(r.id))
                  .map((r) => (
                    <Text key={r.id} style={styles.meta}>
                      · {r.name}
                    </Text>
                  ))}
              </Pressable>
            ))
          )}
        </View>
      ) : mode === 'report' ? (
        <View>
          <SaButton label="Back to reports" variant="outline" onPress={() => setMode('reports')} />
          <View style={{ height: 12 }} />
          <View style={styles.actions}>
            <SaButton
              label="All schools"
              variant={reportSchool === ALL_SCHOOLS ? 'primary' : 'outline'}
              onPress={() => {
                if (reportGroup) void openReport(reportGroup, ALL_SCHOOLS);
              }}
            />
            {(report?.schools || []).map((school) => (
              <SaButton
                key={school.schoolAdminId}
                label={`${school.schoolCode ? `${school.schoolCode} · ` : ''}${school.schoolName || 'School'}`}
                variant={reportSchool === school.schoolAdminId ? 'primary' : 'outline'}
                onPress={() => {
                  if (reportGroup) void openReport(reportGroup, school.schoolAdminId);
                }}
              />
            ))}
          </View>
          <View style={{ height: 12 }} />
          <Text style={styles.meta}>
            Schools see State and National rank only after you release them. School rank stays visible.
          </Text>
          <View style={{ height: 8 }} />
          <View style={styles.actions}>
            {report?.resultFormat === 'responses' ? null : (
              <>
            <SaButton
              label={releasingAll ? 'Releasing…' : 'Release All Results'}
              disabled={releasingAll || Boolean(releasingRank) || reportGroups.length === 0}
              loading={releasingAll}
              onPress={releaseAllResults}
            />
            <SaButton
              label={releasingRank === 'state' ? 'Saving…' : report?.stateRankReleased ? 'Hold State Rank' : 'Release State Rank'}
              variant={report?.stateRankReleased ? 'outline' : 'primary'}
              disabled={Boolean(releasingRank) || releasingAll || !report}
              onPress={() => releaseRank('state', !report?.stateRankReleased)}
            />
            <SaButton
              label={releasingRank === 'national' ? 'Saving…' : report?.nationalRankReleased ? 'Hold National Rank' : 'Release National Rank'}
              variant={report?.nationalRankReleased ? 'outline' : 'primary'}
              disabled={Boolean(releasingRank) || releasingAll || !report}
              onPress={() => releaseRank('national', !report?.nationalRankReleased)}
            />
              </>
            )}
          </View>
          <View style={{ height: 12 }} />
          {busy ? (
            <ActivityIndicator color={colors.navy} style={{ marginTop: 20 }} />
          ) : !report?.rows.length ? (
            <Text style={styles.meta}>No scanned sheets for this test yet.</Text>
          ) : (
            <>
              <SaButton
                label={
                  reportDownloading
                    ? 'Saving…'
                    : report?.resultFormat === 'responses'
                      ? 'Download response sheet'
                      : 'Download CSV (subject-wise)'
                }
                variant="outline"
                disabled={reportDownloading}
                loading={reportDownloading}
                onPress={() => void downloadReportCsv()}
              />
              <View style={{ height: 12 }} />
              {report.rows.map((row, idx) => (
                <View key={`${row.schoolAdminId || ''}-${row.section || ''}-${row.rollNumber || idx}`} style={styles.row}>
                  <Text style={styles.cardTitle}>
                    {row.studentName || (row.rollNumber ? `Roll ${row.rollNumber}` : 'Student')} ·{' '}
                    {row.total}/{row.totalPossible}
                  </Text>
                  <Text style={styles.meta}>
                    {row.schoolCode ? `${row.schoolCode} · ` : ''}
                    {row.schoolName || 'Unknown school'}
                    {row.rollNumber ? ` · Roll ${row.rollNumber}` : ''}
                    {row.section ? ` · Sec ${row.section}` : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {report.subjects
                      .map((subject) => {
                        const marks = row.marks[subject];
                        return `${subject} ${marks ? `${marks.obtained}/${marks.total}` : '—'}`;
                      })
                      .join(' · ')}
                  </Text>
                  <Text style={styles.meta}>
                    {row.percentage}% · School rank {row.rankSchool ?? '—'} · State rank {row.rankState ?? '—'} · National rank {row.rankNational ?? '—'}
                  </Text>
                </View>
              ))}
            </>
          )}
        </View>
      ) : (
        <View style={styles.form}>
          <SaButton label="Back to list" variant="outline" onPress={() => setMode('list')} />

          <SectionTitle>Paper Details</SectionTitle>
          <SaField label="Title" value={name} onChangeText={setName} placeholder="6th Risers+ OT-1 MPC" />
          <View style={styles.twoCol}>
            <View style={styles.col}>
              {cbaProgramme ? (
                <OttFilterDropdown
                  label="Exam"
                  value={normalizeCbaExamName(examName) || ''}
                  options={CBA_EXAM_NAMES.map((exam) => ({ value: exam, label: exam }))}
                  onChange={(exam) => setExamName(exam)}
                />
              ) : (
                <SaField label="Exam Name" value={examName} onChangeText={setExamName} placeholder="OT-1" />
              )}
            </View>
            <View style={styles.col}>
              <SaField
                label="Total Marks"
                value={totalMarks}
                onChangeText={setTotalMarks}
                placeholder="320"
                keyboardType="numeric"
              />
            </View>
          </View>
          <SaField label="Class" value={classNumber} onChangeText={setClassNumber} placeholder="6" />
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <SaField
                label="Duration (min)"
                value={durationMinutes}
                onChangeText={setDurationMinutes}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.col}>
              <SaDateField
                label="Exam date"
                value={examDate}
                onChange={setExamDate}
                placeholder="Select exam date"
              />
            </View>
          </View>

          <SectionTitle>Program / product & stream</SectionTitle>
          <Text style={styles.meta}>
            {cbaProgramme
              ? 'CBA has two exams, Mid-Term and Final Term. Schools scan the same OMR sheet used for IIT. The downloaded result sheet lists the option marked on each question.'
              : 'Pick a product (IIT programs). Then choose the stream combination for this question paper.'}
          </Text>
          <OttFilterDropdown
            label="Program / product"
            value={productCode}
            options={
              products.length
                ? [...products]
                    .filter((p) => !isOpenAccessProduct(p))
                    .sort((a, b) =>
                      String(normalizeProductGroup(a.productGroup) || 'Other').localeCompare(
                        String(normalizeProductGroup(b.productGroup) || 'Other'),
                      ),
                    )
                    .map((p) => ({
                      value: p.code,
                      label: normalizeProductGroup(p.productGroup)
                        ? `[${normalizeProductGroup(p.productGroup)}] ${p.name || p.code}`
                        : p.name || p.code,
                    }))
                : [{ value: '', label: productsError ? 'Products could not be loaded' : 'No products available' }]
            }
            onChange={(code) => {
              if (!code) return;
              const product = products.find((item) => item.code === code);
              setProductCode(code);
              setAssignmentTag(isCbaOmrProgramme(code, product?.name) ? 'English' : '');
              if (isCbaOmrProgramme(code, product?.name)) {
                setExamName((current) => normalizeCbaExamName(current) || 'Mid-Term');
              }
            }}
          />
          <OttFilterDropdown
            label={cbaProgramme ? 'Subject' : 'Stream'}
            value={
              !productCode
                ? ''
                : cbaProgramme
                  ? isAcademicStreamCode(assignmentTag) || !assignmentTag
                    ? 'English'
                    : assignmentTag
                  : assignmentTag
            }
            options={
              !productCode
                ? [{ value: '', label: 'Select a program / product first' }]
                : cbaProgramme
                  ? cbaSubjects
                  : assignmentOptions.length
                    ? assignmentOptions.map((o) => ({
                        value: o.value,
                        label: o.label,
                      }))
                    : [{ value: '', label: 'No streams available for this product' }]
            }
            onChange={(tag) => {
              if (!productCode || !tag) return;
              setAssignmentTag(tag);
            }}
          />

          <SectionTitle>Question paper</SectionTitle>
          <Text style={styles.meta}>
            Upload a PDF or image now
            {selected?.id
              ? ' — it attaches immediately.'
              : ' — it uploads automatically when you save this paper.'}
          </Text>
          <SaButton
            label="Upload PDF / image"
            variant="outline"
            onPress={() => void uploadPaper()}
            disabled={busy}
          />
          {pendingPaper ? (
            <View style={styles.pendingPaperRow}>
              <Text style={styles.meta} numberOfLines={2}>
                Ready: {pendingPaper.name}
              </Text>
              <SaButton
                label="Clear"
                variant="outline"
                onPress={() => setPendingPaper(null)}
                disabled={busy}
              />
            </View>
          ) : null}
          {selected?.questionPaperUrl ? (
            <Text style={styles.meta}>Paper: {selected.questionPaperUrl}</Text>
          ) : null}

          <SectionTitle>OMR Bubble Sheet Mapping</SectionTitle>
          <Text style={styles.meta}>
            Must match exactly which bubbles are printed/filled on the physical sheet — used to
            verify the scanned sheet against this paper.
          </Text>
          <OttFilterDropdown
            label="Sheet Program bubble"
            value={program}
            options={[
              { value: '', label: 'Not set' },
              ...OMR_PROGRAM_LABELS.map((p) => ({ value: p, label: p })),
            ]}
            onChange={(p) => setProgram(p)}
          />
          <OttFilterDropdown
            label="Sheet Test Name bubble"
            value={testName}
            options={[
              { value: '', label: 'Not set' },
              ...OMR_TEST_NAME_LABELS.map((t) => ({ value: t, label: t })),
            ]}
            onChange={(t) => setTestName(t)}
          />
          <OttFilterDropdown
            label="Roll number digits"
            value={rollNumberLength}
            options={Array.from({ length: 9 }, (_, i) => {
              const value = String(i + 2);
              return { value, label: `${value} digits` };
            })}
            onChange={setRollNumberLength}
          />
          <OttFilterDropdown
            label="Roll number alignment"
            value={rollNumberAlignment}
            options={[
              { value: 'left', label: 'Start from first column' },
              { value: 'right', label: 'End at last column' },
            ]}
            onChange={(value) => setRollNumberAlignment(value === 'right' ? 'right' : 'left')}
          />
          <Text style={styles.meta}>
            Example: for a 2-digit left-aligned roll 30, fill 3 in column 1 and 0 in column 2.
          </Text>

          <SectionTitle>School access</SectionTitle>
          <Text style={styles.meta}>
            Schools licensed for {selectedProgramLabel}
            {assignmentTag ? ` with ${assignmentLabel(assignmentTag)}` : ''} automatically receive
            this paper when it is published. Search to find a school.
          </Text>
          {productCode ? (
            <>
              <SaField
                label="Search schools"
                value={schoolSearch}
                onChangeText={setSchoolSearch}
                placeholder="Name, code, or email"
                autoCapitalize="none"
              />
              <Text style={styles.meta}>
                {assignmentSchoolsLoading
                  ? 'Finding schools…'
                  : schoolSearch.trim()
                    ? `${visibleAssignmentSchools.length} of ${assignmentSchools.length} schools`
                    : `${assignmentSchools.length} school${assignmentSchools.length === 1 ? '' : 's'} will receive this paper`}
              </Text>
              {assignmentSchoolsLoading ? null : visibleAssignmentSchools.length === 0 ? (
                <Text style={styles.meta}>
                  {schoolSearch.trim()
                    ? 'No schools match your search.'
                    : 'No licensed schools match this program, class, and stream yet.'}
                </Text>
              ) : (
                visibleAssignmentSchools.map((school) => (
                  <View key={school.id} style={styles.row}>
                    <Text style={styles.cardTitle}>
                      {school.schoolCode ? `${school.schoolCode} — ` : ''}
                      {school.schoolName}
                    </Text>
                    {school.email || school.contactPerson ? (
                      <Text style={styles.meta}>
                        {[school.contactPerson, school.email].filter(Boolean).join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                ))
              )}
            </>
          ) : (
            <Text style={styles.meta}>Select a program to search schools for this paper.</Text>
          )}

          <SectionTitle>Key Uploading</SectionTitle>
          <Text style={styles.meta}>
            Download the CSV template, fill Subject / Question / Answer / Marks / Negative, then
            upload it below.
          </Text>
          <SaButton
            label="Download CSV template"
            variant="outline"
            onPress={() => void downloadKeyTemplate()}
            disabled={busy}
          />
          <Pressable
            style={[styles.uploadCard, (busy || pickingRef.current) && styles.uploadDisabled]}
            onPress={() => void uploadKeyCsv()}
            disabled={busy}
          >
            <Ionicons name="cloud-upload-outline" size={26} color={colors.navy} />
            <Text style={styles.uploadTitle}>Upload answer key CSV</Text>
            <Text style={styles.uploadMeta}>
              Columns: Subject, Question, Answer, Marks, Negative{'\n'}
              Example: Math,1,A,4,1
            </Text>
          </Pressable>

          <OttFilterDropdown
            label="Answer Key"
            value={selectedKeyId || (keyOptions[0]?.id ?? '')}
            options={
              keyOptions.length
                ? keyOptions.map((k) => ({ value: k.id, label: k.label }))
                : [{ value: '', label: 'Upload a CSV key first' }]
            }
            onChange={onSelectKey}
          />

          <SectionTitle>Question Template</SectionTitle>
          {questions.length === 0 ? (
            <Text style={styles.meta}>
              Upload a CSV key to populate subject, question number, answer, marks, and negative
              marks.
            </Text>
          ) : (
            questions.map((q) => (
              <View key={q.number} style={styles.qCard}>
                <View style={styles.qTop}>
                  <Text style={styles.qSubject} numberOfLines={1}>
                    {q.subject ? `${q.subject} · ` : ''}Q{q.number}
                  </Text>
                  <Pressable style={styles.editBtn} onPress={() => openEditQuestion(q)}>
                    <Ionicons name="create-outline" size={14} color={colors.navy} />
                    <Text style={styles.editBtnText}>Edit</Text>
                  </Pressable>
                </View>
                <Text style={styles.qAnswer}>Answer: {(q.correctAnswers || []).join(' / ')}</Text>
                <Text style={styles.meta}>
                  Marks +{q.marks ?? 0} · Negative −{q.negativeMarks ?? 0}
                </Text>
              </View>
            ))
          )}

          <View style={styles.saveRow}>
            <View style={styles.saveCol}>
              <SaButton
                label={busy ? 'Saving…' : 'Save Draft'}
                variant="outline"
                onPress={() => void save(false)}
                disabled={busy}
              />
            </View>
            <View style={styles.saveCol}>
              <SaButton
                label={busy ? 'Saving…' : 'Confirm & Publish'}
                onPress={() => void save(true)}
                disabled={busy}
                loading={busy}
              />
            </View>
          </View>
        </View>
      )}

      <Modal visible={!!editDraft} transparent animationType="slide" onRequestClose={() => setEditDraft(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEditDraft(null)} />
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Edit Q{editDraft?.number}</Text>
            <SaField
              label="Subject"
              value={editDraft?.subject || ''}
              onChangeText={(v) => setEditDraft((d) => (d ? { ...d, subject: v } : d))}
              placeholder="Math"
            />
            <SaField
              label="Answer"
              value={editDraft?.answer || ''}
              onChangeText={(v) => setEditDraft((d) => (d ? { ...d, answer: v } : d))}
              placeholder="A or A|B"
            />
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <SaField
                  label="Marks"
                  value={editDraft?.marks || ''}
                  onChangeText={(v) => setEditDraft((d) => (d ? { ...d, marks: v } : d))}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.col}>
                <SaField
                  label="Negative marks"
                  value={editDraft?.negativeMarks || ''}
                  onChangeText={(v) => setEditDraft((d) => (d ? { ...d, negativeMarks: v } : d))}
                  keyboardType="numeric"
                />
              </View>
            </View>
            <View style={styles.actions}>
              <SaButton label="Cancel" variant="outline" onPress={() => setEditDraft(null)} />
              <SaButton label="Save question" onPress={saveEditQuestion} />
            </View>
          </View>
        </View>
      </Modal>
    </SuperAdminNativeScreen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing['1'],
    paddingBottom: spacing['8'],
  },
  row: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: 14,
    marginBottom: 10,
    gap: 6,
  },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  meta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  storageText: { flex: 1, color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  storageBold: { color: colors.text, fontWeight: '800' },
  pendingPaperRow: {
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceLight,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.surfaceMint,
  },
  badgeText: { color: colors.navy, fontSize: 11, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  col: { flex: 1 },
  uploadCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    backgroundColor: colors.surface,
    padding: 16,
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  uploadDisabled: { opacity: 0.55 },
  uploadTitle: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  uploadMeta: { color: colors.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  qCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 8,
  },
  qTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  qSubject: { color: colors.navy, fontWeight: '700', fontSize: 13, flex: 1 },
  qAnswer: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 6 },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMint,
  },
  editBtnText: { color: colors.navy, fontWeight: '700', fontSize: 12 },
  saveRow: { flexDirection: 'row', gap: 10, marginTop: spacing['4'] },
  saveCol: { flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
    paddingBottom: 28,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: colors.navy, marginBottom: 8 },
});
