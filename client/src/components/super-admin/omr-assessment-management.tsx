import { loadErrorMessage } from "@/lib/http-error";
import { LoadError } from "@/components/LoadError";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Download,
  FileSpreadsheet,
  Folder,
  HardDrive,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { OmrRosterManagement } from './OmrRosterManagement';
import {
  fetchProducts,
  getProductCatalogTags,
  getSubjectsForClass,
  type Product,
} from '@/lib/products';
import {
  downloadOmrAnswerKeyTemplate,
  omrResultsToCsv,
  CBA_EXAM_NAMES,
  isCbaOmrProgramme,
  normalizeCbaExamName,
  OMR_PROGRAM_LABELS,
  OMR_TEST_NAME_LABELS,
  withCbaProgramme,
  parseAnswerKeyCsvClient,
  questionsToCsv,
  saCreateOmrAssessment,
  saDeleteOmrAssessment,
  saDeleteOmrSheet,
  saDeleteOmrSheets,
  saGetOmrStorageStats,
  saImportOmrAnswerKeyFile,
  saGetOmrTestReport,
  saReleaseAllOmrResults,
  saSetOmrRankRelease,
  saListOmrAssessments,
  saListOmrAssignmentSchools,
  type OmrAssignmentSchool,
  saListOmrResults,
  saListOmrTestReports,
  saPurgeOmrSubmittedPhotos,
  saUpdateOmrAssessment,
  saUploadOmrQuestionPaper,
  subjectsFromOmrResults,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSheetResult,
  type OmrStorageStats,
  type OmrTestReport,
  type OmrTestReportGroup,
} from '@/lib/omr-api';
import { downloadOmrTestReportCsv } from '@/lib/omr-test-report-csv';
import { downloadTextFile } from '@/lib/download-text-file';
import {
  academicStreamLabel,
  buildOmrAssignmentOptions,
  isAcademicStreamCode,
  normalizeAcademicStream,
} from '@/lib/academic-streams';
import { isOpenAccessProduct, normalizeProductGroup } from '@/lib/product-groups';
import {
  buildOmrTestReportGroupsFromAssessments,
  buildOmrAssignmentFolderTree,
  buildOmrReportFolderTree,
  classFolderLabel,
  mergeOmrTestReportGroups,
} from '@/lib/omr-browse-folders';

type Mode = 'list' | 'form' | 'results' | 'reports' | 'report';

/** Screen each mode steps back to. `list` is the root — backing out of it
 *  leaves the module, which is the host's call, not ours. */
const MODE_PARENT: Record<Mode, Mode | null> = {
  list: null,
  form: 'list',
  results: 'list',
  reports: 'list',
  report: 'reports',
};

export type OmrAssessmentManagementHandle = {
  /** Steps back one screen. False when already at the list, so the host knows
   *  the press was not consumed and can leave the module itself. */
  goBack: () => boolean;
};

/** "All schools" sentinel — Radix Select rejects an empty-string item value. */
const ALL_SCHOOLS = 'all';

type FormState = {
  name: string;
  examName: string;
  program: string;
  testName: string;
  productCode: string;
  /** Catalog tag: academic stream code (MPC…). */
  assignmentTag: string;
  classNumber: string;
  examDate: string;
  durationMinutes: string;
  totalMarks: string;
  rollNumberLength: string;
  rollNumberAlignment: 'left' | 'right';
  questions: OmrQuestion[];
  keyFileName: string;
};

type ResultSectionGroup = {
  section: string;
  sheets: OmrSheetResult[];
};

type ResultClassGroup = {
  classNumber: string;
  sections: ResultSectionGroup[];
  sheetCount: number;
};

type ResultSchoolGroup = {
  key: string;
  schoolName: string;
  schoolCode: string;
  classes: ResultClassGroup[];
  sheetCount: number;
};

function emptyForm(productCode = ''): FormState {
  return {
    name: '',
    examName: '',
    program: '',
    testName: '',
    productCode,
    assignmentTag: '',
    classNumber: '',
    examDate: '',
    durationMinutes: '30',
    totalMarks: '50',
    rollNumberLength: '10',
    rollNumberAlignment: 'left',
    questions: [],
    keyFileName: '',
  };
}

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

const OmrAssessmentManagement = forwardRef<OmrAssessmentManagementHandle>(
  function OmrAssessmentManagement(_props, ref) {
  const { toast } = useToast();
  const [mode, setModeState] = useState<Mode>('list');
  // Mirrors `mode` so goBack() reads the screen showing right now — a back
  // press must not be answered from a render-stale value.
  const modeRef = useRef<Mode>('list');
  const setMode = useCallback((next: Mode) => {
    modeRef.current = next;
    setModeState(next);
  }, []);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [purgingStorage, setPurgingStorage] = useState(false);
  const [omrStorage, setOmrStorage] = useState<OmrStorageStats | null>(null);
  const [rows, setRows] = useState<OmrAssessment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsError, setProductsError] = useState("");
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [resultsSchoolQuery, setResultsSchoolQuery] = useState('');
  const [viewingSheet, setViewingSheet] = useState<OmrSheetResult | null>(null);
  const [viewingSheetUrl, setViewingSheetUrl] = useState('');
  const [sheetZoom, setSheetZoom] = useState(100);
  const [deletingSheetId, setDeletingSheetId] = useState('');
  const [selectedSheetIds, setSelectedSheetIds] = useState<string[]>([]);
  const [deletingSheets, setDeletingSheets] = useState(false);
  const [reportGroups, setReportGroups] = useState<OmrTestReportGroup[]>([]);
  const [reportGroup, setReportGroup] = useState<OmrTestReportGroup | null>(null);
  const [report, setReport] = useState<OmrTestReport | null>(null);
  const [reportSchool, setReportSchool] = useState<string>(ALL_SCHOOLS);
  const [releasingRank, setReleasingRank] = useState<'' | 'state' | 'national'>('');
  const [releasingAll, setReleasingAll] = useState(false);
  const [assignmentSchools, setAssignmentSchools] = useState<OmrAssignmentSchool[]>([]);
  const [assignmentSchoolsLoading, setAssignmentSchoolsLoading] = useState(false);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [form, setForm] = useState<FormState>(() => emptyForm());
  const [editQ, setEditQ] = useState<OmrQuestion | null>(null);
  const [editDraft, setEditDraft] = useState({
    subject: '',
    answer: '',
    marks: '',
    negativeMarks: '',
  });
  /** Chosen on create before the assessment has an id — uploaded right after save. */
  const [pendingPaperFile, setPendingPaperFile] = useState<File | null>(null);

  // A back press belongs to the screen the user is actually looking at. The
  // host's back bar used to jump straight out to the modules home from a
  // report, throwing away the list and the reports screen behind it.
  const goBack = useCallback(() => {
    const parent = MODE_PARENT[modeRef.current];
    if (!parent) return false;
    if (modeRef.current === 'form') setPendingPaperFile(null);
    setMode(parent);
    return true;
  }, [setMode]);
  useImperativeHandle(ref, () => ({ goBack }), [goBack]);

  const productGroupsForSelect = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      if (isOpenAccessProduct(p)) continue;
      const group = normalizeProductGroup(p.productGroup) || 'Other';
      if (!map.has(group)) map.set(group, []);
      map.get(group)!.push(p);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const selectedProgramLabel = useMemo(() => {
    const product = products.find((p) => p.code === form.productCode);
    return product?.name || form.productCode || 'the selected program';
  }, [products, form.productCode]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === form.productCode) || null,
    [products, form.productCode],
  );
  const cbaProgramme = isCbaOmrProgramme(form.productCode, selectedProduct?.name);

  useEffect(() => {
    if (!cbaProgramme) return;
    if (!form.assignmentTag || isAcademicStreamCode(form.assignmentTag)) {
      setForm((current) =>
        current.assignmentTag === 'English' ? current : { ...current, assignmentTag: 'English' },
      );
    }
  }, [cbaProgramme, form.assignmentTag]);

  useEffect(() => {
    if (mode !== 'form' || !form.productCode) {
      setAssignmentSchools([]);
      return;
    }
    const tag = form.assignmentTag.trim();
    const streamCode = !cbaProgramme && isAcademicStreamCode(tag) ? normalizeAcademicStream(tag) : '';
    const subject = cbaProgramme
      ? isAcademicStreamCode(tag) || !tag
        ? 'English'
        : tag
      : tag;
    let cancelled = false;
    setAssignmentSchoolsLoading(true);
    void saListOmrAssignmentSchools({
      productCode: form.productCode,
      productName: selectedProduct?.name,
      classNumber: form.classNumber.trim(),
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
  }, [
    mode,
    form.productCode,
    form.assignmentTag,
    form.classNumber,
    cbaProgramme,
    selectedProduct?.name,
  ]);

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

  const assignmentFolders = useMemo(() => {
    const nameByCode = new Map(
      products.map((p) => [String(p.code || '').toUpperCase(), p.name || p.code]),
    );
    // Also key by exact code casing used on rows.
    for (const p of products) {
      if (p.code) nameByCode.set(String(p.code), p.name || p.code);
    }
    return buildOmrAssignmentFolderTree(rows, nameByCode);
  }, [rows, products]);

  const resultSubjects = useMemo(
    () =>
      subjectsFromOmrResults(
        results,
        selected?.questions?.map((q) => q.subject || '').filter(Boolean) ||
          (selected?.subject ? [selected.subject] : []),
      ),
    [results, selected],
  );

  const groupedResults = useMemo<ResultSchoolGroup[]>(() => {
    const schools = new Map<
      string,
      {
        schoolName: string;
        schoolCode: string;
        classes: Map<string, Map<string, OmrSheetResult[]>>;
      }
    >();

    for (const sheet of results) {
      const schoolName = String(sheet.schoolName || 'Unknown school').trim() || 'Unknown school';
      const schoolCode = String(sheet.schoolCode || '').trim();
      const schoolId = String(sheet.schoolAdminId || '').trim();
      const schoolKey = schoolId || `${schoolCode.toLowerCase()}::${schoolName.toLowerCase()}`;
      const classNumber = String(sheet.classNumber || selected?.classNumber || 'Unspecified').trim();
      const section = String(sheet.section || 'Unspecified').trim().toUpperCase();

      if (!schools.has(schoolKey)) {
        schools.set(schoolKey, { schoolName, schoolCode, classes: new Map() });
      }
      const school = schools.get(schoolKey)!;
      if (!school.classes.has(classNumber)) school.classes.set(classNumber, new Map());
      const sections = school.classes.get(classNumber)!;
      if (!sections.has(section)) sections.set(section, []);
      sections.get(section)!.push(sheet);
    }

    const compareLabels = (a: string, b: string) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

    return Array.from(schools.entries())
      .map(([key, school]) => {
        const classes = Array.from(school.classes.entries())
          .map(([classNumber, sections]) => {
            const sectionGroups = Array.from(sections.entries())
              .map(([section, sheets]) => ({ section, sheets }))
              .sort((a, b) => compareLabels(a.section, b.section));
            return {
              classNumber,
              sections: sectionGroups,
              sheetCount: sectionGroups.reduce((sum, group) => sum + group.sheets.length, 0),
            };
          })
          .sort((a, b) => compareLabels(a.classNumber, b.classNumber));
        return {
          key,
          schoolName: school.schoolName,
          schoolCode: school.schoolCode,
          classes,
          sheetCount: classes.reduce((sum, group) => sum + group.sheetCount, 0),
        };
      })
      .sort((a, b) => compareLabels(a.schoolName, b.schoolName));
  }, [results, selected?.classNumber]);

  const visibleGroupedResults = useMemo(() => {
    const query = resultsSchoolQuery.trim().toLowerCase();
    if (!query) return groupedResults;
    return groupedResults.filter((school) =>
      [school.schoolName, school.schoolCode].join(' ').toLowerCase().includes(query),
    );
  }, [groupedResults, resultsSchoolQuery]);

  const visibleResultSheetIds = useMemo(
    () =>
      visibleGroupedResults.flatMap((school) =>
        school.classes.flatMap((classGroup) =>
          classGroup.sections.flatMap((sectionGroup) => sectionGroup.sheets.map((sheet) => sheet.id)),
        ),
      ),
    [visibleGroupedResults],
  );

  const cbaSubjects = useMemo(
    () => cbaSubjectChoices(selectedProduct, form.classNumber),
    [selectedProduct, form.classNumber],
  );

  const assignmentOptions = useMemo(() => {
    if (cbaProgramme) return [];
    const catalog = [
      ...getSubjectsForClass(selectedProduct, form.classNumber),
      ...getProductCatalogTags(selectedProduct),
    ];
    const opts = buildOmrAssignmentOptions(catalog, {
      includeStreamFallback: true,
    });
    const tag = form.assignmentTag.trim();
    if (tag && isAcademicStreamCode(tag) && !opts.some((o) => o.value.toLowerCase() === tag.toLowerCase())) {
      opts.push({
        value: normalizeAcademicStream(tag),
        label: academicStreamLabel(tag),
        kind: 'stream',
      });
    }
    return opts;
  }, [cbaProgramme, selectedProduct, form.classNumber, form.assignmentTag]);

  const assignmentLabel = (value: string) => {
    const hit = assignmentOptions.find((o) => o.value === value);
    if (hit) return hit.label;
    return isAcademicStreamCode(value) ? academicStreamLabel(value) : value;
  };

  const loadOmrStorage = useCallback(async () => {
    try {
      setOmrStorage(await saGetOmrStorageStats());
    } catch {
      setOmrStorage(null);
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [list, prods] = await Promise.all([
        saListOmrAssessments(),
        fetchProducts({ strict: true })
        .then((list) => {
          setProductsError("");
          return list;
        })
        .catch((err: unknown) => {
          setProductsError(loadErrorMessage(err, "products")); // shown, not read as "no products" (F-7)
          return [] as Product[];
        }),
      ]);
      setRows(list);
      setProducts(withCbaProgramme(prods));
      setForm((f) => ({
        ...f,
        productCode: f.productCode || withCbaProgramme(prods)[0]?.code || '',
      }));
      void loadOmrStorage();
    } catch (e) {
      toast({
        title: 'Failed to load',
        description: e instanceof Error ? e.message : 'Could not load OMR assessments',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [loadOmrStorage, toast]);

  const purgeSubmittedPhotos = useCallback(async () => {
    const sheets = omrStorage?.submittedSheetsWithPhotos ?? 0;
    const gb = omrStorage?.totalGb ?? 0;
    if (
      !window.confirm(
        `Delete scan photos for ${sheets} submitted/graded sheet(s)?\n\n` +
          `OMR storage now: ${gb} GB.\n` +
          `Scores and answers stay. Photos still used by live scan / verify are kept.`,
      )
    ) {
      return;
    }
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
      void loadOmrStorage();
      toast({
        title: 'Submitted OMR photos deleted',
        description: `Removed ${result.deletedFiles} file(s) from ${result.clearedSheets} sheet(s)${
          result.skippedProtected
            ? ` · skipped ${result.skippedProtected} in-progress`
            : ''
        }. Storage now ${result.totalGb} GB.`,
      });
    } catch (e) {
      toast({
        title: 'Delete failed',
        description: e instanceof Error ? e.message : 'Could not delete OMR photos',
        variant: 'destructive',
      });
    } finally {
      setPurgingStorage(false);
    }
  }, [loadOmrStorage, omrStorage, toast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openCreate = () => {
    setSelected(null);
    setPendingPaperFile(null);
    setForm(emptyForm(products[0]?.code || ''));
    setSchoolSearch('');
    setMode('form');
  };

  const openEdit = (row: OmrAssessment) => {
    setSelected(row);
    setPendingPaperFile(null);
    setForm({
      name: row.name || '',
      examName: isCbaOmrProgramme(row.productCode, row.productName)
        ? normalizeCbaExamName(row.examName) || 'Mid-Term'
        : row.examName || '',
      program: row.program || '',
      testName: row.testName || '',
      productCode: row.productCode || '',
      assignmentTag: assignmentTagFromRow(row),
      classNumber: row.classNumber || '',
      examDate: row.examDate ? String(row.examDate).slice(0, 10) : '',
      durationMinutes: String(row.durationMinutes || 30),
      rollNumberLength: String(row.rollNumberLength || 10),
      rollNumberAlignment: row.rollNumberAlignment === 'right' ? 'right' : 'left',
      totalMarks: String(row.totalMarks || 0),
      questions: row.questions || [],
      keyFileName: row.questions?.length ? `Saved key (${row.questions.length} Q)` : '',
    });
    setSchoolSearch('');
    setMode('form');
  };

  const openResults = async (row: OmrAssessment) => {
    setSelected(row);
    setBusy(true);
    try {
      setSelectedSheetIds([]);
      setResultsSchoolQuery('');
      setResults(await saListOmrResults(row.id));
      setMode('results');
    } catch (e) {
      toast({
        title: 'Results failed',
        description: e instanceof Error ? e.message : 'Could not load results',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const openSheetViewer = (sheet: OmrSheetResult) => {
    setViewingSheet(sheet);
    setViewingSheetUrl(sheet.correctedImageUrl || sheet.imageUrl || '');
    setSheetZoom(100);
  };

  const closeSheetViewer = () => {
    setViewingSheet(null);
    setViewingSheetUrl('');
    setSheetZoom(100);
  };

  const deleteScannedSheet = async (sheet: OmrSheetResult) => {
    const label = sheet.rollNumber ? `Roll ${sheet.rollNumber}` : 'this scanned sheet';
    if (
      !window.confirm(
        `Delete ${label}? This permanently removes it from Teacher, Student and Admin dashboards.`,
      )
    ) {
      return;
    }
    setDeletingSheetId(sheet.id);
    try {
      await saDeleteOmrSheet(sheet.id);
      setResults((current) => current.filter((row) => row.id !== sheet.id));
      setSelectedSheetIds((current) => current.filter((id) => id !== sheet.id));
      if (viewingSheet?.id === sheet.id) closeSheetViewer();
      toast({ title: 'Scanned sheet deleted' });
    } catch (error) {
      toast({
        title: 'Delete failed',
        description: error instanceof Error ? error.message : 'Could not delete scanned sheet',
        variant: 'destructive',
      });
    } finally {
      setDeletingSheetId('');
    }
  };

  const toggleSheetSelected = (sheetId: string) => {
    setSelectedSheetIds((current) =>
      current.includes(sheetId) ? current.filter((id) => id !== sheetId) : [...current, sheetId],
    );
  };

  const toggleSheetsSelected = (sheetIds: string[], selected: boolean) => {
    setSelectedSheetIds((current) => {
      const next = new Set(current);
      for (const id of sheetIds) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return [...next];
    });
  };

  const deleteSelectedSheets = async () => {
    const ids = selectedSheetIds.filter((id) => results.some((row) => row.id === id));
    if (!ids.length || deletingSheets) return;
    if (
      !window.confirm(
        `Delete ${ids.length} scanned sheet${ids.length === 1 ? '' : 's'}? This permanently removes them from Teacher, Student and Admin dashboards.`,
      )
    ) {
      return;
    }
    setDeletingSheets(true);
    try {
      const deletedIds = await saDeleteOmrSheets(ids);
      const gone = new Set(deletedIds);
      setResults((current) => current.filter((row) => !gone.has(row.id)));
      setSelectedSheetIds([]);
      if (viewingSheet && gone.has(viewingSheet.id)) closeSheetViewer();
      toast({
        title: `${deletedIds.length} scanned sheet${deletedIds.length === 1 ? '' : 's'} deleted`,
      });
    } catch (error) {
      toast({
        title: 'Delete failed',
        description: error instanceof Error ? error.message : 'Could not delete scanned sheets',
        variant: 'destructive',
      });
    } finally {
      setDeletingSheets(false);
    }
  };

  const downloadResultsCsv = async () => {
    if (!results.length) return;
    const filename = `${(selected?.name || 'omr-results').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`;
    const csv = omrResultsToCsv(results, {
      assessmentName: selected?.name,
      subjects: resultSubjects,
      resultFormat: isCbaOmrProgramme(selected?.productCode, selected?.productName) ? 'responses' : 'marks',
      questionCount: selected?.totalQuestions,
    });
    const saved = await downloadTextFile(filename, `\uFEFF${csv}`);
    if (!saved.ok && !saved.cancelled) {
      toast({
        title: 'CSV download failed',
        description: saved.message || 'Could not save the results CSV',
        variant: 'destructive',
      });
    }
  };

  const failToast = (title: string, e: unknown, fallback: string) =>
    toast({
      title,
      description: e instanceof Error ? e.message : fallback,
      variant: 'destructive',
    });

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
      setMode('reports');
    } catch (e) {
      failToast('Test reports failed', e, 'Could not load test reports');
    } finally {
      setBusy(false);
    }
  };

  /** Loads one consolidated cross-school report. School ranks and state ranks
   * are always computed server-side over every school, so narrowing to one
   * school keeps its true state-wide standing. */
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
      failToast('Test report failed', e, 'Could not load the test report');
    } finally {
      setBusy(false);
    }
  };

  const releaseAllResults = async () => {
    if (releasingAll || releasingRank || reportGroups.length === 0) return;
    const count = reportGroups.length;
    if (
      !window.confirm(
        `Release State and National ranks for all ${count} OMR test report${count === 1 ? '' : 's'}? Schools will see those ranks. School rank stays visible. You can still hold one report afterwards.`,
      )
    ) {
      return;
    }
    setReleasingAll(true);
    try {
      const result = await saReleaseAllOmrResults();
      const flags = { stateRankReleased: true, nationalRankReleased: true };
      setReportGroups((groups) => groups.map((group) => ({ ...group, ...flags })));
      setReportGroup((current) => (current ? { ...current, ...flags } : current));
      setReport((current) => (current ? { ...current, ...flags } : current));
      toast({
        title: 'All results released',
        description: `${result.count} test report${result.count === 1 ? '' : 's'} now show State and National ranks.`,
      });
    } catch (e) {
      failToast('Release all failed', e, 'Could not release all results');
    } finally {
      setReleasingAll(false);
    }
  };

  const releaseRank = async (scope: 'state' | 'national', released: boolean) => {
    if (!report?.key || releasingRank || releasingAll) return;
    const label = scope === 'state' ? 'State' : 'National';
    const action = released ? 'Release' : 'Hold';
    if (
      !window.confirm(
        `${action} ${label} Rank for ${report.name || report.testName}? Schools ${released ? 'will see' : 'will stop seeing'} this rank. School rank stays visible.`,
      )
    ) {
      return;
    }
    setReleasingRank(scope);
    try {
      const next = await saSetOmrRankRelease({ key: report.key, scope, released });
      setReport((current) => (current ? { ...current, ...next } : current));
      setReportGroup((current) => (current ? { ...current, ...next } : current));
      setReportGroups((groups) => groups.map((group) => (group.key === report.key ? { ...group, ...next } : group)));
      toast({ title: `${label} rank ${released ? 'released' : 'held'}` });
    } catch (e) {
      failToast('Rank release failed', e, `Could not ${action.toLowerCase()} ${label} rank`);
    } finally {
      setReleasingRank('');
    }
  };

  const downloadReportCsv = async () => {
    if (!report?.rows.length) return;
    const saved = await downloadOmrTestReportCsv(report);
    if (!saved.ok && !saved.cancelled) {
      toast({
        title: 'CSV download failed',
        description: saved.message || 'Could not save the test report CSV',
        variant: 'destructive',
      });
    }
  };

  const remove = async (row: OmrAssessment) => {
    if (!window.confirm(`Delete assessment "${row.name}"?`)) return;
    try {
      await saDeleteOmrAssessment(row.id);
      await loadList();
      toast({ title: 'Deleted' });
    } catch (e) {
      toast({
        title: 'Delete failed',
        description: e instanceof Error ? e.message : 'Could not delete',
        variant: 'destructive',
      });
    }
  };

  const onCsvFile = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = parseAnswerKeyCsvClient(text);
      if (!parsed.length) {
        toast({
          title: 'Empty key',
          description: 'Use columns: Subject,Question,Answer,Marks,Negative',
          variant: 'destructive',
        });
        return;
      }
      const sum = parsed.reduce((s, q) => s + (Number(q.marks) || 0), 0);
      setForm((f) => ({
        ...f,
        questions: parsed,
        keyFileName: file.name,
        totalMarks: sum > 0 ? String(sum) : f.totalMarks,
      }));
      if (selected?.id) {
        try {
          const updated = await saImportOmrAnswerKeyFile(selected.id, file);
          setSelected(updated);
          if (updated.questions?.length) {
            setForm((f) => ({
              ...f,
              questions: updated.questions,
              keyFileName: file.name,
            }));
          }
        } catch {
          // Local parse already applied — save will persist.
        }
      }
      toast({ title: 'Key loaded', description: `${parsed.length} questions ready` });
    } catch (e) {
      toast({
        title: 'Import failed',
        description: e instanceof Error ? e.message : 'Could not read CSV',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const onPaperFile = async (file: File | null) => {
    if (!file) return;
    if (!selected?.id) {
      setPendingPaperFile(file);
      toast({ title: 'Question paper ready', description: `${file.name} will upload when you save` });
      return;
    }
    setBusy(true);
    try {
      const updated = await saUploadOmrQuestionPaper(selected.id, file);
      setSelected(updated);
      setPendingPaperFile(null);
      toast({ title: 'Question paper uploaded' });
    } catch (e) {
      toast({
        title: 'Upload failed',
        description: e instanceof Error ? e.message : 'Could not upload paper',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const save = async (publish: boolean) => {
    if (!form.name.trim() || !form.productCode.trim()) {
      toast({
        title: 'Missing fields',
        description: 'Title and program / product are required',
        variant: 'destructive',
      });
      return;
    }
    const cbaPaper = isCbaOmrProgramme(form.productCode, products.find((p) => p.code === form.productCode)?.name);
    if (cbaPaper && !normalizeCbaExamName(form.examName)) {
      toast({
        title: 'Missing exam',
        description: 'CBA papers must be Mid-Term or Final Term',
        variant: 'destructive',
      });
      return;
    }
    if (!cbaPaper && !form.assignmentTag.trim()) {
      toast({
        title: 'Missing stream',
        description: 'Select a stream for this question paper',
        variant: 'destructive',
      });
      return;
    }
    if (!form.classNumber.trim()) {
      toast({
        title: 'Missing class',
        description: 'Enter the class number (for example 6, not 6th).',
        variant: 'destructive',
      });
      return;
    }
    const product = products.find((p) => p.code === form.productCode);
    // The question count comes from the answer key; never invent one (it would grade every sheet against 'A').
    if (form.questions.length === 0) {
      toast({
        title: 'Answer key needed',
        description: 'Upload or enter the answer key before saving this paper.',
        variant: 'destructive',
      });
      return;
    }
    const qs = form.questions;
    const tag = form.assignmentTag.trim();
    const streamCode = isAcademicStreamCode(tag) ? normalizeAcademicStream(tag) : '';
    const cbaSubject = cbaPaper ? (isAcademicStreamCode(tag) || !tag ? 'English' : tag) : '';
    const body = {
      name: form.name.trim(),
      examName: (cbaPaper ? normalizeCbaExamName(form.examName) : form.examName.trim()) || undefined,
      program: form.program.trim() || undefined,
      testName: form.testName.trim() || undefined,
      stream: cbaPaper ? '' : streamCode || '',
      productCode: form.productCode,
      productName: product?.name,
      classNumber: form.classNumber.trim(),
      subject: cbaPaper ? cbaSubject : tag || 'General',
      examDate: form.examDate.trim() || undefined,
      durationMinutes: Number(form.durationMinutes) || 30,
      totalQuestions: qs.length,
      totalMarks: Number(form.totalMarks) || 0,
      rollNumberLength: Math.min(10, Math.max(2, Number(form.rollNumberLength) || 10)),
      rollNumberAlignment: form.rollNumberAlignment,
      questions: qs,
      answerKeyText: questionsToCsv(qs),
      publish,
      status: publish ? 'published' : 'draft',
    };
    setBusy(true);
    try {
      let assessmentId = selected?.id || '';
      if (selected?.id) {
        await saUpdateOmrAssessment(selected.id, body);
      } else {
        const created = await saCreateOmrAssessment(body);
        assessmentId = created.id;
      }
      if (pendingPaperFile && assessmentId) {
        try {
          await saUploadOmrQuestionPaper(assessmentId, pendingPaperFile);
          setPendingPaperFile(null);
        } catch (paperErr) {
          toast({
            title: publish ? 'Published (paper upload failed)' : 'Draft saved (paper upload failed)',
            description:
              paperErr instanceof Error
                ? paperErr.message
                : 'Open the paper to retry question paper upload',
            variant: 'destructive',
          });
          await loadList();
          setMode('list');
          return;
        }
      }
      await loadList();
      setMode('list');
      toast({ title: publish ? 'Published' : 'Draft saved' });
    } catch (e) {
      toast({
        title: 'Save failed',
        description: e instanceof Error ? e.message : 'Could not save',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const openEditQuestion = (q: OmrQuestion) => {
    setEditQ(q);
    setEditDraft({
      subject: q.subject || '',
      answer: (q.correctAnswers || []).join('|'),
      marks: String(q.marks ?? 1),
      negativeMarks: String(q.negativeMarks ?? 0),
    });
  };

  const saveEditQuestion = () => {
    if (!editQ) return;
    const answers = [
      ...new Set(
        editDraft.answer
          .split(/[,|/]/)
          .map((v) => v.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
          .filter(Boolean),
      ),
    ].sort();
    if (!answers.length) {
      toast({ title: 'Enter at least one answer', variant: 'destructive' });
      return;
    }
    const marks = Number(editDraft.marks);
    const negativeMarks = Number(editDraft.negativeMarks);
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q) =>
        q.number === editQ.number
          ? {
              ...q,
              subject: editDraft.subject.trim() || undefined,
              correctAnswers: answers,
              marks: Number.isFinite(marks) ? marks : 1,
              negativeMarks: Number.isFinite(negativeMarks) ? Math.max(0, negativeMarks) : 0,
            }
          : q,
      ),
    }));
    setEditQ(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading OMR assessments…
      </div>
    );
  }

  if (mode === 'results') {
    return (
      <div className="space-y-4 p-1">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">OMR Assignments</h2>
            <p className="text-sm text-slate-500">
              {selected?.name || 'Assessment'} — scanned sheets with subject-wise marks
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                const allSelected =
                  visibleResultSheetIds.length > 0 &&
                  visibleResultSheetIds.every((id) => selectedSheetIds.includes(id));
                setSelectedSheetIds(allSelected ? [] : visibleResultSheetIds);
              }}
              disabled={!visibleResultSheetIds.length || deletingSheets}
            >
              {visibleResultSheetIds.length > 0 &&
              visibleResultSheetIds.every((id) => selectedSheetIds.includes(id))
                ? 'Clear selection'
                : 'Select all'}
            </Button>
            <Button
              variant="destructive"
              onClick={() => void deleteSelectedSheets()}
              disabled={!selectedSheetIds.length || deletingSheets}
            >
              {deletingSheets ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" />
              )}
              Delete selected{selectedSheetIds.length ? ` (${selectedSheetIds.length})` : ''}
            </Button>
            <Button
              variant="outline"
              onClick={() => void downloadResultsCsv()}
              disabled={!results.length}
            >
              <Download className="mr-2 h-4 w-4" />
              {isCbaOmrProgramme(selected?.productCode, selected?.productName)
                ? 'Download response sheet'
                : 'Download CSV'}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setResultsSchoolQuery('');
                setMode('list');
              }}
            >
              Back to list
            </Button>
          </div>
        </div>
        {results.length === 0 ? (
          <p className="text-sm text-slate-500">No scanned sheets yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={resultsSchoolQuery}
                onChange={(e) => setResultsSchoolQuery(e.target.value)}
                placeholder="Search schools by name or code"
                aria-label="Search schools"
                className="pl-9"
              />
            </div>
            {resultsSchoolQuery.trim() ? (
              <p className="text-xs text-slate-500">
                {visibleGroupedResults.length} of {groupedResults.length} school
                {groupedResults.length === 1 ? '' : 's'}
              </p>
            ) : null}
            {visibleGroupedResults.length === 0 ? (
              <p className="text-sm text-slate-500">No schools match your search.</p>
            ) : null}
            {visibleGroupedResults.map((school, schoolIndex) => (
              <details
                key={school.key}
                open={schoolIndex === 0}
                className="overflow-hidden rounded-2xl border bg-white shadow-sm"
              >
                <summary className="cursor-pointer select-none bg-slate-50 px-4 py-3 font-bold text-slate-900">
                  {school.schoolName}
                  {school.schoolCode ? ` (${school.schoolCode})` : ''}
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    {school.sheetCount} scanned sheet{school.sheetCount === 1 ? '' : 's'}
                  </span>
                </summary>

                <div className="space-y-3 p-3">
                  {school.classes.map((classGroup) => (
                    <details key={classGroup.classNumber} open className="overflow-hidden rounded-xl border">
                      <summary className="cursor-pointer select-none bg-white px-4 py-3 font-semibold text-slate-800">
                        Class {classGroup.classNumber}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {classGroup.sheetCount} sheet{classGroup.sheetCount === 1 ? '' : 's'}
                        </span>
                      </summary>

                      <div className="space-y-3 border-t bg-slate-50/50 p-3">
                        {classGroup.sections.map((sectionGroup) => (
                          <details key={sectionGroup.section} open className="overflow-hidden rounded-xl border bg-white">
                            <summary className="cursor-pointer select-none px-4 py-2.5 font-medium text-slate-700">
                              Section {sectionGroup.section}
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                {sectionGroup.sheets.length} scanned sheet
                                {sectionGroup.sheets.length === 1 ? '' : 's'}
                              </span>
                            </summary>

                            <div className="overflow-x-auto border-t">
                              <table className="min-w-full text-sm">
                                <thead className="bg-slate-50 text-left text-slate-600">
                                  <tr>
                                    <th className="w-10 px-3 py-2">
                                      <input
                                        type="checkbox"
                                        aria-label={`Select all sheets in section ${sectionGroup.section}`}
                                        checked={
                                          sectionGroup.sheets.length > 0 &&
                                          sectionGroup.sheets.every((sheet) => selectedSheetIds.includes(sheet.id))
                                        }
                                        disabled={deletingSheets}
                                        onChange={(event) =>
                                          toggleSheetsSelected(
                                            sectionGroup.sheets.map((sheet) => sheet.id),
                                            event.target.checked,
                                          )
                                        }
                                      />
                                    </th>
                                    <th className="px-3 py-2">Roll</th>
                                    <th className="px-3 py-2">Student</th>
                                    <th className="px-3 py-2">Scanned Sheet</th>
                                    {resultSubjects.map((subject) => (
                                      <th key={subject} className="px-3 py-2">{subject}</th>
                                    ))}
                                    <th className="px-3 py-2">Total</th>
                                    <th className="px-3 py-2">%</th>
                                    <th className="px-3 py-2">Action</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {sectionGroup.sheets.map((sheet) => (
                                    <tr key={sheet.id} className="border-t">
                                      <td className="px-3 py-2">
                                        <input
                                          type="checkbox"
                                          aria-label={`Select roll ${sheet.rollNumber || sheet.id}`}
                                          checked={selectedSheetIds.includes(sheet.id)}
                                          disabled={deletingSheets}
                                          onChange={() => toggleSheetSelected(sheet.id)}
                                        />
                                      </td>
                                      <td className="px-3 py-2">{sheet.rollNumber || '—'}</td>
                                      <td className="px-3 py-2">
                                        {sheet.studentName || sheet.rollNumber || 'Sheet'}
                                      </td>
                                      <td className="px-3 py-2">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={!sheet.correctedImageUrl && !sheet.imageUrl}
                                          onClick={() => openSheetViewer(sheet)}
                                        >
                                          View sheet
                                        </Button>
                                      </td>
                                      {resultSubjects.map((subject) => {
                                        const marks = sheet.subjectMarks?.[subject];
                                        return (
                                          <td key={subject} className="px-3 py-2">
                                            {marks ? `${marks.obtained}/${marks.total}` : '—'}
                                          </td>
                                        );
                                      })}
                                      <td className="px-3 py-2">
                                        {sheet.marksObtained ?? 0}/{sheet.totalMarks ?? 0}
                                      </td>
                                      <td className="px-3 py-2">{sheet.percentage ?? 0}%</td>
                                      <td className="px-3 py-2">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="destructive"
                                          disabled={deletingSheets || deletingSheetId === sheet.id}
                                          onClick={() => void deleteScannedSheet(sheet)}
                                        >
                                          {deletingSheetId === sheet.id ? (
                                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                          ) : (
                                            <Trash2 className="mr-1.5 h-4 w-4" />
                                          )}
                                          Delete
                                        </Button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </details>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}

        <Dialog
          open={!!viewingSheet}
          onOpenChange={(open) => {
            if (!open) closeSheetViewer();
          }}
        >
          <DialogContent className="flex h-[92vh] w-[96vw] max-w-6xl flex-col gap-3 overflow-hidden p-4 sm:p-5">
            <DialogHeader className="shrink-0 pr-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <DialogTitle>
                  Scanned sheet{viewingSheet?.rollNumber ? ` — Roll ${viewingSheet.rollNumber}` : ''}
                </DialogTitle>
                <div className="flex items-center gap-1 rounded-lg border bg-white p-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Zoom out"
                    disabled={sheetZoom <= 50}
                    onClick={() => setSheetZoom((zoom) => Math.max(50, zoom - 25))}
                  >
                    <ZoomOut className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-w-16 tabular-nums"
                    title="Reset zoom"
                    onClick={() => setSheetZoom(100)}
                  >
                    {sheetZoom}%
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Zoom in"
                    disabled={sheetZoom >= 300}
                    onClick={() => setSheetZoom((zoom) => Math.min(300, zoom + 25))}
                  >
                    <ZoomIn className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </DialogHeader>
            <div className="flex min-h-0 flex-1 items-start overflow-auto rounded-xl bg-slate-950 p-3">
              {viewingSheetUrl ? (
                <img
                  src={viewingSheetUrl}
                  alt={`Scanned OMR sheet${viewingSheet?.rollNumber ? ` for roll ${viewingSheet.rollNumber}` : ''}`}
                  className="mx-auto h-auto max-w-none shrink-0 object-contain transition-[width] duration-150"
                  style={{ width: `${sheetZoom}%` }}
                  onError={() => {
                    if (
                      viewingSheet?.imageUrl &&
                      viewingSheetUrl !== viewingSheet.imageUrl
                    ) {
                      setViewingSheetUrl(viewingSheet.imageUrl);
                    }
                  }}
                />
              ) : (
                <div className="self-center text-sm text-slate-300">Sheet image is unavailable.</div>
              )}
            </div>
            <DialogFooter className="shrink-0">
              <Button type="button" variant="outline" onClick={closeSheetViewer}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (mode === 'reports') {
    const reportFolders = buildOmrReportFolderTree(reportGroups);
    return (
      <div className="space-y-4 p-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Test reports</h2>
            <p className="text-sm text-slate-500">
              Built from your Assignments — browse by Program → Class → Test → Stream (
              {reportGroups.length} total).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={releasingAll || reportGroups.length === 0}
              onClick={() => void releaseAllResults()}
            >
              {releasingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Release All Results
            </Button>
            <Button variant="outline" onClick={() => setMode('list')}>
              Back to list
            </Button>
          </div>
        </div>
        {busy ? (
          <div className="flex items-center justify-center py-16 text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading test reports…
          </div>
        ) : reportGroups.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
            No test reports yet. Create OMR assignments first — each paper appears here under its
            program, class, test, and stream.
          </p>
        ) : (
          <div className="space-y-3">
            {reportFolders.map((program) => (
              <details
                key={program.program}
                open={reportFolders.length <= 3}
                className="overflow-hidden rounded-2xl border bg-white shadow-sm"
              >
                <summary className="cursor-pointer select-none bg-slate-50 px-4 py-3 font-bold text-slate-900">
                  <Folder className="mr-2 inline h-4 w-4 text-slate-500" />
                  {program.program}
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    {program.reportCount} report{program.reportCount === 1 ? '' : 's'}
                  </span>
                </summary>

                <div className="space-y-2 border-t p-3">
                  {program.classes.map((classFolder) => (
                    <details
                      key={`${program.program}:${classFolder.classNumber}`}
                      open
                      className="overflow-hidden rounded-xl border"
                    >
                      <summary className="cursor-pointer select-none bg-white px-4 py-2.5 font-semibold text-slate-800">
                        {classFolderLabel(classFolder.classNumber)}
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          {classFolder.reportCount} report
                          {classFolder.reportCount === 1 ? '' : 's'}
                        </span>
                      </summary>

                      <div className="space-y-2 border-t bg-slate-50/60 p-2.5">
                        {classFolder.tests.map((testFolder) => (
                          <details
                            key={`${program.program}:${classFolder.classNumber}:${testFolder.testName}`}
                            open
                            className="overflow-hidden rounded-lg border bg-white"
                          >
                            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700">
                              {testFolder.testName}
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                {testFolder.reportCount} report
                                {testFolder.reportCount === 1 ? '' : 's'}
                              </span>
                            </summary>

                            <div className="space-y-2 border-t p-2">
                              {testFolder.streams.map((streamFolder) => (
                                <div
                                  key={`${program.program}:${classFolder.classNumber}:${testFolder.testName}:${streamFolder.stream}`}
                                  className="rounded-lg border border-slate-100 bg-slate-50/80"
                                >
                                  <p className="border-b border-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                                    {streamFolder.stream === 'NO_STREAM'
                                      ? 'No stream'
                                      : academicStreamLabel(streamFolder.stream)}
                                  </p>
                                  <div className="space-y-2 p-2">
                                    {streamFolder.reports.map((group) => (
                                      <div
                                        key={group.key}
                                        className="rounded-xl border bg-white p-3 shadow-sm"
                                      >
                                        <p className="font-bold text-slate-900">{group.name}</p>
                                        <p className="text-sm text-slate-500">
                                          {group.testName}
                                          {group.program ? ` · ${group.program}` : ''} · Class{' '}
                                          {group.classNumber}
                                          {group.stream
                                            ? ` · ${academicStreamLabel(group.stream)}`
                                            : ''}
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                          {group.assessmentIds.length} assignment
                                          {group.assessmentIds.length === 1 ? '' : 's'}
                                          {group.subjects.length
                                            ? ` · ${group.subjects.join(' · ')}`
                                            : ''}
                                        </p>
                                        <p className="mt-1 text-xs text-slate-600">
                                          State rank: {group.stateRankReleased ? 'released' : 'held'}
                                          {' · '}
                                          National rank: {group.nationalRankReleased ? 'released' : 'held'}
                                        </p>
                                        <div className="mt-2">
                                          <Button size="sm" onClick={() => void openReport(group)}>
                                            <FileSpreadsheet className="mr-2 h-4 w-4" />
                                            Open report
                                          </Button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </details>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'report') {
    const schools = report?.schools || [];
    return (
      <div className="space-y-4 p-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{report?.name || 'Test report'}</h2>
            <p className="text-sm text-slate-500">
              {report?.testName}
              {report?.program ? ` · ${report.program}` : ''} · Class {report?.classNumber}
              {report?.stream ? ` · ${academicStreamLabel(report.stream)}` : ''} — subject-wise
              marks with school and national ranks. Schools see State and National rank only after you release them.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={reportSchool}
              onValueChange={(value) => {
                if (reportGroup) void openReport(reportGroup, value);
              }}
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder="All schools" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SCHOOLS}>All schools</SelectItem>
                {schools.map((school) => (
                  <SelectItem key={school.schoolAdminId} value={school.schoolAdminId}>
                    {school.schoolCode ? `${school.schoolCode} — ` : ''}
                    {school.schoolName || 'School'} ({school.studentsCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {report?.resultFormat === 'responses' ? null : (
              <>
            <Button
              type="button"
              disabled={releasingAll || Boolean(releasingRank) || reportGroups.length === 0}
              onClick={() => void releaseAllResults()}
            >
              {releasingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Release All Results
            </Button>
            <Button
              type="button"
              variant={report?.stateRankReleased ? 'outline' : 'default'}
              disabled={Boolean(releasingRank) || releasingAll}
              onClick={() => void releaseRank('state', !report?.stateRankReleased)}
            >
              {releasingRank === 'state' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {report?.stateRankReleased ? 'Hold State Rank' : 'Release State Rank'}
            </Button>
            <Button
              type="button"
              variant={report?.nationalRankReleased ? 'outline' : 'default'}
              disabled={Boolean(releasingRank) || releasingAll}
              onClick={() => void releaseRank('national', !report?.nationalRankReleased)}
            >
              {releasingRank === 'national' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {report?.nationalRankReleased ? 'Hold National Rank' : 'Release National Rank'}
            </Button>
              </>
            )}
            <Button
              variant="outline"
              onClick={() => void downloadReportCsv()}
              disabled={!report?.rows.length}
            >
              <Download className="mr-2 h-4 w-4" />
              {report?.resultFormat === 'responses' ? 'Download response sheet' : 'Download CSV'}
            </Button>
            <Button variant="outline" onClick={() => setMode('reports')}>
              Back to reports
            </Button>
          </div>
        </div>
        {busy ? (
          <div className="flex items-center justify-center py-16 text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading report…
          </div>
        ) : !report?.rows.length ? (
          <p className="text-sm text-slate-500">No scanned sheets for this test yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2">S.NO</th>
                  <th className="px-3 py-2">School Code</th>
                  <th className="px-3 py-2">School Name</th>
                  <th className="px-3 py-2">Roll No</th>
                  <th className="px-3 py-2">Section</th>
                  <th className="px-3 py-2">Student</th>
                  {report.subjects.map((subject) => (
                    <th key={subject} className="px-3 py-2">
                      {subject}
                    </th>
                  ))}
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2">%</th>
                  <th className="px-3 py-2">School Rank</th>
                  <th className="px-3 py-2">State Rank</th><th className="px-3 py-2">National Rank</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row, idx) => (
                  <tr key={`${row.schoolAdminId || ''}-${row.section || ''}-${row.rollNumber || idx}`} className="border-t">
                    <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2">{row.schoolCode || '—'}</td>
                    <td className="px-3 py-2">{row.schoolName || '—'}</td>
                    <td className="px-3 py-2">{row.rollNumber || '—'}</td>
                    <td className="px-3 py-2">{row.section || '—'}</td>
                    <td className="px-3 py-2">{row.studentName || '—'}</td>
                    {report.subjects.map((subject) => {
                      const marks = row.marks[subject];
                      return (
                        <td key={subject} className="px-3 py-2">
                          {marks ? `${marks.obtained}/${marks.total}` : '—'}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 font-semibold">
                      {row.total}/{row.totalPossible}
                    </td>
                    <td className="px-3 py-2">{row.percentage}%</td>
                    <td className="px-3 py-2">{row.rankSchool ?? row.rank}</td>
                    <td className="px-3 py-2">{row.rankState ?? "—"}</td><td className="px-3 py-2">{row.rankNational ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'form') {
    return (
      <div className="mx-auto max-w-4xl space-y-6 p-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {selected ? 'Edit OMR paper' : 'Create OMR paper'}
            </h2>
            <p className="text-sm text-slate-500">
              {form.questions.length || 0} questions · {selected?.status === 'published' ? 'Published' : 'Draft'}
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              setPendingPaperFile(null);
              setMode('list');
            }}
          >
            Back to list
          </Button>
        </div>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Paper Details</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label>Title</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="6th Risers+ OT-1 MPC"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{cbaProgramme ? 'Exam' : 'Exam Name'}</Label>
              {cbaProgramme ? (
                <Select
                  value={normalizeCbaExamName(form.examName) || undefined}
                  onValueChange={(examName) => setForm({ ...form, examName })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Mid-Term or Final Term" />
                  </SelectTrigger>
                  <SelectContent>
                    {CBA_EXAM_NAMES.map((exam) => (
                      <SelectItem key={exam} value={exam}>
                        {exam}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={form.examName}
                  onChange={(e) => setForm({ ...form, examName: e.target.value })}
                  placeholder="OT-1"
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Total Marks</Label>
              <Input
                type="number"
                value={form.totalMarks}
                onChange={(e) => setForm({ ...form, totalMarks: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Class</Label>
              <Input
                value={form.classNumber}
                onChange={(e) => setForm({ ...form, classNumber: e.target.value })}
                placeholder="6"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Duration (min)</Label>
              <Input
                type="number"
                value={form.durationMinutes}
                onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>Exam date</Label>
              <Input
                type="date"
                value={form.examDate}
                onChange={(e) => setForm({ ...form, examDate: e.target.value })}
              />
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Program / product &amp; stream</h3>
          <p className="text-xs text-slate-500">
            {cbaProgramme
              ? 'CBA has two exams, Mid-Term and Final Term. Schools scan the same OMR sheet used for IIT. The downloaded result sheet lists the option marked on each question.'
              : 'Pick a product (IIT programs). Then choose the stream combination for this question paper.'}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Program / product</Label>
              <Select
                value={form.productCode}
                onValueChange={(code) => {
                  const product = products.find((item) => item.code === code);
                  const nextCba = isCbaOmrProgramme(code, product?.name);
                  setForm({
                    ...form,
                    productCode: code,
                    assignmentTag: nextCba ? 'English' : '',
                    examName: nextCba ? normalizeCbaExamName(form.examName) || 'Mid-Term' : form.examName,
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select program or product" />
                </SelectTrigger>
                <SelectContent>
                  {productGroupsForSelect.map(([group, items]) => (
                    <SelectGroup key={group}>
                      <SelectLabel>{group}</SelectLabel>
                      {items.map((p) => (
                        <SelectItem key={p.code} value={p.code}>
                          {p.name || p.code}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{cbaProgramme ? 'Subject' : 'Stream'}</Label>
              <Select
                value={(cbaProgramme ? (isAcademicStreamCode(form.assignmentTag) ? 'English' : form.assignmentTag) : form.assignmentTag) || undefined}
                onValueChange={(assignmentTag) => setForm({ ...form, assignmentTag })}
                disabled={!form.productCode}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      cbaProgramme
                        ? 'English'
                        : form.productCode
                          ? assignmentOptions.length
                            ? 'Select stream'
                            : 'No streams available for this product'
                          : 'Select a program / product first'
                    }
                  />
                </SelectTrigger>
                <SelectContent className="z-[200] max-h-72 bg-white text-slate-900">
                  {(cbaProgramme ? cbaSubjects : assignmentOptions).map((opt) => (
                    <SelectItem key={`stream:${opt.value}`} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Question paper</h3>
          <p className="text-sm text-slate-500">
            Upload a PDF or image now
            {selected?.id
              ? ' — it attaches immediately.'
              : ' — it uploads automatically when you save this paper.'}
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            <Upload className="h-4 w-4" />
            {pendingPaperFile
              ? pendingPaperFile.name
              : selected?.questionPaperUrl
                ? 'Replace question paper'
                : 'Choose PDF or image'}
            <input
              type="file"
              accept="application/pdf,image/*"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                void onPaperFile(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
          </label>
          {pendingPaperFile ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
              <p className="truncate text-xs text-emerald-900">Ready: {pendingPaperFile.name}</p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPendingPaperFile(null)}
                disabled={busy}
              >
                Clear
              </Button>
            </div>
          ) : null}
          {selected?.questionPaperUrl ? (
            <p className="truncate text-xs text-slate-500">Paper: {selected.questionPaperUrl}</p>
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">OMR Bubble Sheet Mapping</h3>
          <p className="text-xs text-slate-500">
            Must match exactly which bubbles are printed/filled on the physical sheet — used to
            verify the scanned sheet against this paper.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Sheet Program bubble (required for Test reports)</Label>
              <Select
                value={form.program || undefined}
                onValueChange={(program) => setForm({ ...form, program })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Not set" />
                </SelectTrigger>
                <SelectContent>
                  {OMR_PROGRAM_LABELS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Sheet Test Name bubble (required for Test reports)</Label>
              <Select
                value={form.testName || undefined}
                onValueChange={(testName) => setForm({ ...form, testName })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Not set" />
                </SelectTrigger>
                <SelectContent>
                  {OMR_TEST_NAME_LABELS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Roll number digits</Label>
              <Select
                value={form.rollNumberLength}
                onValueChange={(rollNumberLength) => setForm({ ...form, rollNumberLength })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 9 }, (_, i) => String(i + 2)).map((value) => (
                    <SelectItem key={value} value={value}>{value} digits</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Roll number alignment</Label>
              <Select
                value={form.rollNumberAlignment}
                onValueChange={(value) => setForm({ ...form, rollNumberAlignment: value === 'right' ? 'right' : 'left' })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">Start from first column</SelectItem>
                  <SelectItem value="right">End at last column</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Example: for a 2-digit left-aligned roll 30, fill 3 in column 1 and 0 in column 2.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">School access</h3>
          <p className="text-sm text-slate-600">
            Schools licensed for <span className="font-semibold text-slate-900">{selectedProgramLabel}</span>
            {form.assignmentTag ? (
              <>
                {' '}
                with{' '}
                <span className="font-semibold text-slate-900">
                  {assignmentLabel(form.assignmentTag)}
                </span>
              </>
            ) : null}{' '}
            automatically receive this paper when it is published. Search below to find a school.
          </p>
          {form.productCode ? (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  placeholder="Search schools by name, code, or email"
                  aria-label="Search schools"
                  className="pl-9"
                />
              </div>
              <p className="text-xs text-slate-500">
                {assignmentSchoolsLoading
                  ? 'Finding schools…'
                  : schoolSearch.trim()
                    ? `${visibleAssignmentSchools.length} of ${assignmentSchools.length} schools`
                    : `${assignmentSchools.length} school${assignmentSchools.length === 1 ? '' : 's'} will receive this paper`}
              </p>
              <div className="max-h-56 overflow-y-auto rounded-xl border">
                {assignmentSchoolsLoading ? (
                  <p className="px-3 py-4 text-sm text-slate-500">Loading schools…</p>
                ) : visibleAssignmentSchools.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-slate-500">
                    {schoolSearch.trim()
                      ? 'No schools match your search.'
                      : 'No licensed schools match this program, class, and stream yet.'}
                  </p>
                ) : (
                  <ul className="divide-y">
                    {visibleAssignmentSchools.map((school) => (
                      <li key={school.id} className="px-3 py-2 text-sm">
                        <p className="font-semibold text-slate-900">
                          {school.schoolCode ? `${school.schoolCode} — ` : ''}
                          {school.schoolName}
                        </p>
                        {school.email || school.contactPerson ? (
                          <p className="text-xs text-slate-500">
                            {[school.contactPerson, school.email].filter(Boolean).join(' · ')}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a program to search schools for this paper.</p>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Key Uploading</h3>
          <p className="text-sm text-slate-500">
            Download the CSV template (Subject, Question, Answer, Marks, Negative), fill it, then
            upload.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => downloadOmrAnswerKeyTemplate()}>
              <Download className="mr-2 h-4 w-4" />
              Download CSV template
            </Button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-slate-50">
              <Upload className="h-4 w-4" />
              Upload answer key CSV
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  void onCsvFile(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <div className="space-y-1.5">
            <Label>Answer Key</Label>
            <Input
              readOnly
              value={
                form.keyFileName ||
                (form.questions.length
                  ? `${form.questions.length} questions loaded`
                  : 'Upload a CSV key first')
              }
            />
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">Question Template</h3>
          {form.questions.length === 0 ? (
            <p className="text-sm text-slate-500">
              Upload a CSV key to populate subject, question number, answer, marks, and negative
              marks.
            </p>
          ) : (
            <div className="space-y-2">
              {form.questions.map((q) => (
                <div
                  key={q.number}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {q.subject ? `${q.subject} · ` : ''}Q{q.number}
                    </p>
                    <p className="text-sm text-slate-700">
                      Answer: {(q.correctAnswers || []).join(' / ')}
                    </p>
                    <p className="text-xs text-slate-500">
                      Marks +{q.marks ?? 0} · Negative −{q.negativeMarks ?? 0}
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={() => openEditQuestion(q)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" />
                    Edit
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-2 pb-6">
          <Button variant="outline" disabled={busy} onClick={() => void save(false)}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Draft
          </Button>
          <Button disabled={busy} onClick={() => void save(true)}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Confirm & Publish
          </Button>
        </div>

        <Dialog open={!!editQ} onOpenChange={(open) => !open && setEditQ(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Q{editQ?.number}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Subject</Label>
                <Input
                  value={editDraft.subject}
                  onChange={(e) => setEditDraft({ ...editDraft, subject: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Answer</Label>
                <Input
                  value={editDraft.answer}
                  onChange={(e) => setEditDraft({ ...editDraft, answer: e.target.value })}
                  placeholder="A or A|B"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Marks</Label>
                  <Input
                    type="number"
                    value={editDraft.marks}
                    onChange={(e) => setEditDraft({ ...editDraft, marks: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Negative marks</Label>
                  <Input
                    type="number"
                    value={editDraft.negativeMarks}
                    onChange={(e) => setEditDraft({ ...editDraft, negativeMarks: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditQ(null)}>
                Cancel
              </Button>
              <Button onClick={saveEditQuestion}>Save question</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-1">
      {productsError ? <LoadError message={productsError} onRetry={() => void loadList()} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">OMR Assessments</h2>
          <p className="text-sm text-slate-500">
            Create papers and upload answer keys. Schools with the selected program get access
            automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700">
            <HardDrive className="h-4 w-4 text-slate-500" />
            <span>
              OMR storage:{' '}
              <span className="font-semibold tabular-nums">
                {omrStorage ? `${omrStorage.totalGb} GB` : '—'}
              </span>
              {omrStorage ? (
                <span className="ml-1 text-xs text-slate-500">
                  ({omrStorage.submittedSheetsWithPhotos} submitted with photos)
                </span>
              ) : null}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="ml-1 h-7 border-red-200 text-red-700 hover:bg-red-50"
              disabled={purgingStorage || !omrStorage || omrStorage.submittedSheetsWithPhotos <= 0}
              onClick={() => void purgeSubmittedPhotos()}
            >
              {purgingStorage ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="mr-1 h-3.5 w-3.5" />
              )}
              Delete submitted photos
            </Button>
          </div>
          <Button variant="outline" onClick={() => void openReports()}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Test reports
          </Button>
          <Button onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Create assessment
          </Button>
        </div>
      </div>

      <OmrRosterManagement />
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
          No OMR assessments yet. Create the first one for a program.
        </p>
      ) : (
        <div className="space-y-3">
          {assignmentFolders.map((program) => (
            <details
              key={program.productCode}
              open={assignmentFolders.length <= 3}
              className="overflow-hidden rounded-2xl border bg-white shadow-sm"
            >
              <summary className="cursor-pointer select-none bg-slate-50 px-4 py-3 font-bold text-slate-900">
                <Folder className="mr-2 inline h-4 w-4 text-slate-500" />
                {program.productName}
                <span className="ml-2 text-sm font-normal text-slate-500">
                  {program.paperCount} paper{program.paperCount === 1 ? '' : 's'}
                </span>
              </summary>

              <div className="space-y-2 border-t p-3">
                {program.classes.map((classFolder) => (
                  <details
                    key={`${program.productCode}:${classFolder.classNumber}`}
                    open
                    className="overflow-hidden rounded-xl border"
                  >
                    <summary className="cursor-pointer select-none bg-white px-4 py-2.5 font-semibold text-slate-800">
                      {classFolderLabel(classFolder.classNumber)}
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {classFolder.paperCount} paper{classFolder.paperCount === 1 ? '' : 's'}
                      </span>
                    </summary>

                    <div className="space-y-2 border-t bg-slate-50/60 p-2.5">
                      {classFolder.tests.map((testFolder) => (
                        <details
                          key={`${program.productCode}:${classFolder.classNumber}:${testFolder.testName}`}
                          open
                          className="overflow-hidden rounded-lg border bg-white"
                        >
                          <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700">
                            {testFolder.testName}
                            <span className="ml-2 text-xs font-normal text-slate-500">
                              {testFolder.paperCount} paper{testFolder.paperCount === 1 ? '' : 's'}
                            </span>
                          </summary>

                          <div className="space-y-2 border-t p-2">
                            {testFolder.streams.map((streamFolder) => (
                              <div
                                key={`${program.productCode}:${classFolder.classNumber}:${testFolder.testName}:${streamFolder.stream}`}
                                className="rounded-lg border border-slate-100 bg-slate-50/80"
                              >
                                <p className="border-b border-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                                  {streamFolder.stream === 'NO_STREAM'
                                    ? 'No stream'
                                    : academicStreamLabel(streamFolder.stream)}
                                </p>
                                <div className="space-y-2 p-2">
                                  {streamFolder.papers.map((row) => (
                                    <div
                                      key={row.id}
                                      className="rounded-xl border bg-white p-3 shadow-sm transition hover:border-slate-300"
                                    >
                                      <button
                                        type="button"
                                        className="w-full text-left"
                                        onClick={() => openEdit(row)}
                                      >
                                        <p className="font-bold text-slate-900">{row.name}</p>
                                        <p className="mt-1 text-xs text-slate-500">
                                          {row.testName || row.program
                                            ? `Sheet: ${[row.testName, row.program].filter(Boolean).join(' · ')}`
                                            : 'Sheet Test Name not set'}
                                        </p>
                                        <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                                          {row.status}
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                          {row.totalQuestions} Q · {row.totalMarks} marks
                                        </p>
                                      </button>
                                      <div className="mt-2 flex flex-wrap gap-2">
                                        <Button size="sm" onClick={() => void openResults(row)}>
                                          View results
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => openEdit(row)}>
                                          Edit
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => void remove(row)}>
                                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                                          Delete
                                        </Button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
  },
);

export default OmrAssessmentManagement;
