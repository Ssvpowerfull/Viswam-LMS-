import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SaButton, SaDateField, SaField, SectionTitle } from '@/src/components/super-admin/form-ui';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import {
  fetchSchoolAdminsForPicker,
  hydrateSchoolAdminsCache,
  peekSchoolAdminsCache,
  type SchoolAdmin,
} from '@/src/lib/super-admin/admins';
import {
  OMR_PROGRAM_LABELS,
  OMR_TEST_NAME_LABELS,
  saCreateOmrAssessment,
  saDeleteOmrAssessment,
  saGetOmrSchoolLeaderboard,
  saImportOmrAnswerKey,
  saListOmrAssessments,
  saListOmrResults,
  saUpdateOmrAssessment,
  saUploadOmrQuestionPaper,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSchoolLeaderboardEntry,
  type OmrSheetResult,
} from '@/src/lib/omr-api';
import { OmrSheetDetailModal } from '@/src/components/omr/OmrResultsViews';
import { colors, radius, spacing } from '@/src/theme';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';

const ANSWER_KEY_CSV_TEMPLATE = `Subject,Question,Answer,Marks,Negative
Math,1,A,4,1
Math,2,B,4,1
Physics,3,C,4,1
Physics,4,D,4,1
Chemistry,5,A|B,4,1
`;

function schoolLabel(s: SchoolAdmin) {
  return s.schoolName || s.name || s.username || s.email || String(s._id).slice(-6);
}

type Mode = 'list' | 'create' | 'detail' | 'results';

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

const STREAM_OPTIONS = ['MPC', 'BIPC', 'MEC', 'CEC', 'MBIPC', 'General'];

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
  const [schools, setSchools] = useState<SchoolAdmin[]>(() => peekSchoolAdminsCache() || []);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  const schoolsLoadRef = useRef<Promise<void> | null>(null);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);
  const [resultsView, setResultsView] = useState<'all' | 'bySchool'>('all');
  const [schoolLeaderboard, setSchoolLeaderboard] = useState<OmrSchoolLeaderboardEntry[]>([]);
  const [schoolBoardLoading, setSchoolBoardLoading] = useState(false);
  const [schoolBoardLoaded, setSchoolBoardLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Expo DocumentPicker rejects if a second pick starts while one is open. */
  const pickingRef = useRef(false);

  const [name, setName] = useState('');
  const [examName, setExamName] = useState('');
  const [program, setProgram] = useState('');
  const [testName, setTestName] = useState('');
  const [productCode, setProductCode] = useState('');
  const [stream, setStream] = useState('');
  const [classNumber, setClassNumber] = useState('8');
  const [subject, setSubject] = useState('');
  const [examDate, setExamDate] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [totalQuestions, setTotalQuestions] = useState('50');
  const [totalMarks, setTotalMarks] = useState('50');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [questions, setQuestions] = useState<OmrQuestion[]>([]);
  const [keyOptions, setKeyOptions] = useState<AnswerKeyOption[]>([]);
  const [selectedKeyId, setSelectedKeyId] = useState('');
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [schoolsOpen, setSchoolsOpen] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) => schoolLabel(s).toLowerCase().includes(q));
  }, [schools, schoolSearch]);

  const schoolsTriggerLabel = useMemo(() => {
    if (!selectedSchoolIds.length) return 'Select schools';
    if (selectedSchoolIds.length === 1) {
      const one = schools.find((s) => String(s._id) === selectedSchoolIds[0]);
      return one ? schoolLabel(one) : '1 school selected';
    }
    if (selectedSchoolIds.length === schools.length && schools.length > 0) {
      return `All schools (${schools.length})`;
    }
    return `${selectedSchoolIds.length} schools selected`;
  }, [selectedSchoolIds, schools]);

  const allFilteredSelected =
    filteredSchools.length > 0 &&
    filteredSchools.every((s) => selectedSchoolIds.includes(String(s._id)));

  const toggleAllFiltered = () => {
    if (allFilteredSelected) {
      const remove = new Set(filteredSchools.map((s) => String(s._id)));
      setSelectedSchoolIds((prev) => prev.filter((id) => !remove.has(id)));
      return;
    }
    setSelectedSchoolIds((prev) => {
      const next = new Set(prev);
      for (const s of filteredSchools) next.add(String(s._id));
      return [...next];
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, prods] = await Promise.all([
        saListOmrAssessments(),
        fetchProducts().catch(() => [] as Product[]),
      ]);
      setRows(list);
      setProducts(prods);
      if (!productCode && prods[0]?.code) setProductCode(prods[0].code);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [productCode]);

  const ensureSchoolsLoaded = useCallback(async () => {
    if (schoolsLoadRef.current) return schoolsLoadRef.current;
    schoolsLoadRef.current = (async () => {
      try {
        if (!schools.length) {
          const cached = await hydrateSchoolAdminsCache();
          if (cached?.length) setSchools(cached);
        }
        setSchoolsLoading(true);
        const admins = await fetchSchoolAdminsForPicker();
        if (admins.length) setSchools(admins);
      } catch {
        // Keep cached / empty list; picker still usable if cache hit.
      } finally {
        setSchoolsLoading(false);
        schoolsLoadRef.current = null;
      }
    })();
    return schoolsLoadRef.current;
  }, [schools.length]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void hydrateSchoolAdminsCache().then((cached) => {
      if (cached?.length) setSchools((prev) => (prev.length ? prev : cached));
    });
  }, []);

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
    setStream('');
    setClassNumber('8');
    setSubject('');
    setExamDate('');
    setDurationMinutes('30');
    setTotalQuestions('50');
    setTotalMarks('50');
    setSelectedSchoolIds([]);
    setQuestions([]);
    setKeyOptions([]);
    setSelectedKeyId('');
    setSelected(null);
    setEditDraft(null);
  };

  const openCreate = () => {
    resetForm();
    setMode('create');
    void ensureSchoolsLoaded();
  };

  const openDetail = (row: OmrAssessment) => {
    setSelected(row);
    setName(row.name);
    setExamName(row.examName || '');
    setProgram(row.program || '');
    setTestName(row.testName || '');
    setProductCode(row.productCode);
    setStream((row.stream || '').toUpperCase());
    setClassNumber(row.classNumber);
    setSubject(row.subject);
    setExamDate(row.examDate ? String(row.examDate).slice(0, 10) : '');
    setDurationMinutes(String(row.durationMinutes || 30));
    setTotalQuestions(String(row.totalQuestions));
    setTotalMarks(String(row.totalMarks));
    setSelectedSchoolIds((row.targetSchoolAdminIds || []).map(String));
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
    setMode('detail');
    void ensureSchoolsLoaded();
  };

  const toggleSchool = (id: string) => {
    setSelectedSchoolIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const buildBody = (publish: boolean) => {
    const product = products.find((p) => p.code === productCode);
    const qs = questions.length
      ? questions
      : Array.from({ length: Number(totalQuestions) || 1 }, (_, i) => ({
          number: i + 1,
          subject: subject.trim() || undefined,
          correctAnswers: ['A'],
          marks: 1,
          negativeMarks: 0,
        }));
    return {
      name: name.trim(),
      examName: examName.trim() || undefined,
      program: program.trim() || undefined,
      testName: testName.trim() || undefined,
      stream: stream.trim() || undefined,
      productCode,
      productName: product?.name,
      classNumber: classNumber.trim(),
      subject: subject.trim() || stream.trim() || 'General',
      examDate: examDate.trim() || undefined,
      durationMinutes: Number(durationMinutes) || 30,
      totalQuestions: qs.length || Number(totalQuestions) || 1,
      totalMarks: Number(totalMarks) || 0,
      questions: qs,
      answerKeyText: questionsToCsv(qs),
      targetSchoolAdminIds: selectedSchoolIds,
      publish,
    };
  };

  const save = async (publish: boolean) => {
    if (!name.trim() || !productCode.trim()) {
      Alert.alert('Missing fields', 'Title and program are required');
      return;
    }
    if (publish && selectedSchoolIds.length === 0) {
      Alert.alert(
        'Select schools',
        'Choose at least one school so teachers can see this OMR assessment.',
      );
      return;
    }
    if (!classNumber.trim()) {
      Alert.alert('Missing class', 'Class number is required');
      return;
    }
    setBusy(true);
    try {
      const body = buildBody(publish);
      if (mode === 'create') {
        await saCreateOmrAssessment(body);
      } else if (selected?.id) {
        await saUpdateOmrAssessment(selected.id, {
          ...body,
          status: publish ? 'published' : 'draft',
        });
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
    if (!selected?.id || busy || pickingRef.current) return;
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
    setBusy(true);
    try {
      const updated = await saUploadOmrQuestionPaper(
        selected.id,
        asset.uri,
        asset.name || 'paper.pdf',
        asset.mimeType,
      );
      setSelected(updated);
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
        subject: q.subject || subject.trim() || undefined,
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
        ? 'OMR Results'
        : mode === 'create'
          ? 'Create OMR paper'
          : name.trim() || 'Edit OMR paper';

  const screenSubtitle =
    mode === 'list'
      ? 'Create papers, upload answer keys, assign schools'
      : mode === 'results'
        ? selected?.name || 'Results'
        : formSubtitle;

  const screenBadge =
    mode === 'list'
      ? 'Programs'
      : mode === 'results'
        ? 'Results'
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
          <SaButton label="Create assessment" onPress={openCreate} />
          <View style={{ height: 12 }} />
          {rows.length === 0 ? (
            <Text style={styles.meta}>No OMR assessments yet. Create the first one for a program.</Text>
          ) : (
            rows.map((row) => (
              <Pressable key={row.id} style={styles.row} onPress={() => openDetail(row)}>
                <Text style={styles.cardTitle}>{row.name}</Text>
                <Text style={styles.meta}>
                  {row.productCode}
                  {row.stream ? ` · ${row.stream}` : ''} · Class {row.classNumber} · {row.subject}
                </Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{row.status.toUpperCase()}</Text>
                </View>
                <Text style={styles.meta}>
                  {row.totalQuestions} Q · {row.totalMarks} marks ·{' '}
                  {(row.targetSchoolAdminIds || []).length} schools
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
                      Topper: {s.topper.studentName || (s.topper.rollNumber ? `Roll ${s.topper.rollNumber}` : 'Student')}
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
            results.map((r) => (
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
                <Text style={styles.meta}>
                  Rank sec {r.rankSection ?? '-'} · class {r.rankClass ?? '-'} · school{' '}
                  {r.rankSchool ?? '-'} · {r.status}
                </Text>
                {r.programMismatch || r.testNameMismatch ? (
                  <Text style={[styles.meta, { color: colors.danger }]}>⚠ Program/Test name mismatch</Text>
                ) : null}
              </Pressable>
            ))
          )}
          <OmrSheetDetailModal
            sheet={detailSheet}
            questions={selected?.questions || []}
            visible={!!detailSheet}
            onClose={() => setDetailSheet(null)}
          />
        </View>
      ) : (
        <View style={styles.form}>
          <SaButton label="Back to list" variant="outline" onPress={() => setMode('list')} />

          <SectionTitle>Paper Details</SectionTitle>
          <SaField label="Title" value={name} onChangeText={setName} placeholder="6th Risers+ OT-1 MBIPC" />
          <View style={styles.twoCol}>
            <View style={styles.col}>
              <SaField label="Exam Name" value={examName} onChangeText={setExamName} placeholder="OT-1" />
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
          <SaField label="Class" value={classNumber} onChangeText={setClassNumber} placeholder="6th" />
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

          <SectionTitle>Program & Stream</SectionTitle>
          <OttFilterDropdown
            label="Program"
            value={productCode}
            options={
              products.length
                ? products.map((p) => ({ value: p.code, label: p.name || p.code }))
                : [{ value: '', label: 'No programs available' }]
            }
            onChange={(code) => {
              if (!code) return;
              setProductCode(code);
              setStream('');
            }}
          />
          <OttFilterDropdown
            label="Stream (e.g. MPC, BIPC)"
            value={productCode ? stream : ''}
            options={
              !productCode
                ? [{ value: '', label: 'Select a program first' }]
                : STREAM_OPTIONS.map((s) => ({ value: s, label: s }))
            }
            onChange={(s) => {
              if (!productCode || !s) return;
              setStream(s);
              setSubject(s);
            }}
          />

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

          <SectionTitle>Assign schools</SectionTitle>
          <Text style={styles.dropdownLabel}>Schools</Text>
          <Pressable
            style={styles.dropdownTrigger}
            onPress={() => {
              setSchoolSearch('');
              setSchoolsOpen(true);
              void ensureSchoolsLoaded();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Schools: ${schoolsTriggerLabel}`}
          >
            <Text style={styles.dropdownTriggerText} numberOfLines={1}>
              {schoolsTriggerLabel}
            </Text>
            <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
          </Pressable>
          {selectedSchoolIds.length > 0 ? (
            <Text style={styles.meta}>
              {selectedSchoolIds.length} of {schools.length} schools assigned
            </Text>
          ) : (
            <Text style={styles.meta}>Optional — leave empty to assign later</Text>
          )}

          {mode === 'detail' && selected ? (
            <>
              <SectionTitle>Question paper</SectionTitle>
              <SaButton
                label="Upload PDF / image"
                variant="outline"
                onPress={() => void uploadPaper()}
                disabled={busy}
              />
              {selected.questionPaperUrl ? (
                <Text style={styles.meta}>Paper: {selected.questionPaperUrl}</Text>
              ) : null}
            </>
          ) : null}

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
                label={busy ? 'Saving…' : 'Confirm & Save'}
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
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setEditDraft(null)} />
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

      <Modal
        visible={schoolsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSchoolsOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setSchoolsOpen(false)} />
          <View
            style={[
              styles.schoolSheet,
              {
                maxHeight: windowHeight * 0.78,
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            <View style={styles.schoolSheetHead}>
              <Text style={styles.modalTitle}>Assign schools</Text>
              <Pressable onPress={() => setSchoolsOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={schoolSearch}
                onChangeText={setSchoolSearch}
                placeholder="Search schools…"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.schoolToolbar}>
              <Text style={styles.meta}>
                {schoolsLoading && schools.length > 0 ? 'Refreshing… · ' : ''}
                {filteredSchools.length} of {schools.length}
                {selectedSchoolIds.length ? ` · ${selectedSchoolIds.length} selected` : ''}
              </Text>
              <Pressable onPress={toggleAllFiltered} hitSlop={8} disabled={!filteredSchools.length}>
                <Text style={styles.selectAllText}>
                  {allFilteredSelected ? 'Clear filtered' : 'Select all'}
                </Text>
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: windowHeight * 0.48 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {schoolsLoading && schools.length === 0 ? (
                <View style={{ paddingVertical: 28, alignItems: 'center' }}>
                  <ActivityIndicator color={colors.navy} />
                  <Text style={[styles.meta, { marginTop: 10 }]}>Loading schools…</Text>
                </View>
              ) : filteredSchools.length === 0 ? (
                <Text style={[styles.meta, { paddingHorizontal: 16, paddingVertical: 20 }]}>
                  {schoolSearch.trim() ? 'No schools match your search.' : 'No schools available.'}
                </Text>
              ) : (
                filteredSchools.map((s) => {
                  const id = String(s._id);
                  const on = selectedSchoolIds.includes(id);
                  return (
                    <Pressable key={id} style={styles.schoolRow} onPress={() => toggleSchool(id)}>
                      <Ionicons
                        name={on ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={on ? colors.emerald : colors.textMuted}
                      />
                      <Text style={styles.schoolName} numberOfLines={2}>
                        {schoolLabel(s)}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.schoolDoneWrap}>
              <SaButton label="Done" onPress={() => setSchoolsOpen(false)} />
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
  dropdownLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: 6,
  },
  dropdownTriggerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  schoolSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  schoolSheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 8,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  schoolToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  selectAllText: { color: colors.navy, fontWeight: '700', fontSize: 13 },
  schoolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  schoolName: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '500' },
  schoolDoneWrap: { paddingHorizontal: 16, paddingTop: 10 },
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
