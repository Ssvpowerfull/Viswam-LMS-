import { loadErrorMessage } from "@/lib/http-error";
import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExamPerformanceReports } from '@/components/super-admin/exam-performance-reports';
import { useToast } from '@/hooks/use-toast';
import { getExamClassStrings } from '@/lib/exam-classes';
import { normalizeQuestionOptions } from '@/lib/exam-question-display';
import {
  EXAM_SUBJECTS,
  EXAM_TYPES,
  examSubjectKey,
  addExamQuestion,
  bulkUploadExamQuestions,
  convertPdfToQuestions,
  uploadExamPaper,
  uploadQuestionImage,
  createExam,
  deleteExam,
  deleteExamQuestion,
  fetchExamQuestions,
  fetchSchoolAdmins,
  fetchSuperAdminExam,
  fetchSuperAdminExams,
  updateExam,
  type CreateExamInput,
  type Exam,
  type ExamQuestion,
  type ExamSubject,
  type ExamType,
  type QuestionType,
  type SchoolAdminOption,
} from '@/lib/exam-api';
import {
  SuperAdminEmptyState,
  SuperAdminInnerPage,
  SA_BTN_OUTLINE,
  SA_BTN_PRIMARY,
} from '@/components/super-admin/premium';
import {
  CloudDownload,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { downloadExamQuestionsCsvTemplate } from '@/lib/exam-questions-csv';
import {
  fetchProducts,
  getProductClassNumbers,
  getSubjectsForClass,
  productStructureSlotLabel,
  type Product,
} from '@/lib/products';

function subjectChoices(product: Product | null, classes: string[]) {
  const labels = new Map<string, string>();
  if (!product) return [] as { key: string; label: string }[];
  const slots = classes.length ? classes : getProductClassNumbers(product);
  for (const cls of slots) {
    for (const name of getSubjectsForClass(product, cls)) {
      const key = examSubjectKey(name);
      if (key && !labels.has(key)) labels.set(key, name);
    }
  }
  return [...labels.entries()].map(([key, label]) => ({ key, label }));
}

const emptyForm = (): CreateExamInput => ({
  title: '',
  description: '',
  examType: 'weekend',
  productCode: '',
  assignedClasses: [],
  subjects: [],
  maxAttempts: 1,
  duration: 60,
  totalQuestions: 0,
  totalMarks: 0,
  instructions: '',
  startDate: new Date().toISOString().slice(0, 16),
  endDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
  board: 'CBSE',
  isSchoolSpecific: false,
  isAllBoards: false,
  audienceMode: 'all',
  targetStates: [],
  targetZones: [],
  targetSchools: [],
});

function toLocalDatetime(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function examTypeLabel(t: ExamType) {
  return EXAM_TYPES.find((x) => x.value === t)?.label || t;
}

export default function ExamManagement() {
  const desktopApp = isDesktopApp();
  const { toast } = useToast();
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsError, setProductsError] = useState("");
  const [schools, setSchools] = useState<SchoolAdminOption[]>([]);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Exam | null>(null);
  const [form, setForm] = useState<CreateExamInput>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [qForm, setQForm] = useState({
    questionText: '',
    questionType: 'mcq' as QuestionType,
    subject: 'maths' as ExamSubject,
    marks: 4,
    negativeMarks: 1,
    explanation: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    correctIndices: [] as number[],
    integerAnswer: '',
    blankAnswer: '',
    questionImage: '',
  });
  const [questionImageFiles, setQuestionImageFiles] = useState<File[]>([]);
  const [optionImageFiles, setOptionImageFiles] = useState<(File | null)[]>([null, null, null, null]);
  const csvRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLInputElement>(null);
  const [csvImportSubjects, setCsvImportSubjects] = useState<ExamSubject[]>([]);

  const selectedExam = useMemo(
    () => exams.find((e) => e._id === selectedId) || null,
    [exams, selectedId],
  );

  const examSubjectList = useMemo((): ExamSubject[] => {
    if (!selectedExam) return [];
    const fromList = (selectedExam.subjects || []).filter(Boolean) as ExamSubject[];
    if (fromList.length) return fromList;
    if (selectedExam.subject) return [selectedExam.subject as ExamSubject];
    return ['maths'];
  }, [selectedExam]);

  useEffect(() => {
    // Single-subject exams: auto-select. Multi-subject: user must pick before upload.
    if (examSubjectList.length === 1) {
      setCsvImportSubjects(examSubjectList);
    } else {
      setCsvImportSubjects([]);
    }
  }, [examSubjectList]);

  const schoolState = (s: SchoolAdminOption) => (s.schoolDetails?.state || s.state || '').trim();
  const schoolZone = (s: SchoolAdminOption) =>
    (s.schoolDetails?.area || s.schoolDetails?.district || '').trim();
  const schoolZoneLabels = (s: SchoolAdminOption) =>
    [s.schoolDetails?.area, s.schoolDetails?.district]
      .map((value) => (value || '').trim())
      .filter(Boolean);

  const stateOptions = useMemo(() => {
    const seen = new Map<string, string>();
    schools.forEach((s) => {
      const label = schoolState(s);
      if (!label) return;
      const key = label.toLowerCase();
      if (!seen.has(key)) seen.set(key, label);
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [schools]);

  const zoneOptions = useMemo(() => {
    const seen = new Map<string, string>();
    schools.forEach((s) => {
      schoolZoneLabels(s).forEach((label) => {
        const key = label.toLowerCase();
        if (!seen.has(key)) seen.set(key, label);
      });
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [schools]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) => {
      const label = `${s.schoolName || s.fullName || s.email || ''} ${schoolState(s)} ${schoolZone(s)}`.toLowerCase();
      return label.includes(q);
    });
  }, [schools, schoolSearch]);

  const loadExams = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSuperAdminExams();
      setExams(Array.isArray(data) ? data : []);
    } catch (e) {
      toast({ title: 'Failed to load exams', description: String(e), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadQuestions = useCallback(
    async (examId: string) => {
      setQuestionsLoading(true);
      try {
        const data = await fetchExamQuestions(examId);
        setQuestions(Array.isArray(data) ? data : []);
      } catch (e) {
        toast({ title: 'Failed to load questions', description: String(e), variant: 'destructive' });
        setQuestions([]);
      } finally {
        setQuestionsLoading(false);
      }
    },
    [toast],
  );

  const loadProducts = () =>
    fetchProducts({ strict: true })
      .then((list) => {
        setProductsError("");
        return list;
      })
      .catch((err: unknown) => {
        setProductsError(loadErrorMessage(err, "products")); // shown, not read as "no products" (F-7)
        return [] as Product[];
      })
      .then((list) => setProducts(list.filter((p) => p.isActive !== false)));

  useEffect(() => {
    void loadExams();
    void fetchSchoolAdmins()
      .then(setSchools)
      .catch(() => {});
    void loadProducts();
  }, [loadExams]);

  useEffect(() => {
    if (selectedId) void loadQuestions(selectedId);
    else setQuestions([]);
  }, [selectedId, loadQuestions]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = async (exam: Exam) => {
    try {
      const full = await fetchSuperAdminExam(exam._id);
      setEditing(full);
      setForm({
        title: full.title,
        description: full.description || '',
        examType: full.examType,
        productCode: full.productCode || '',
        assignedClasses: getExamClassStrings(full),
        subjects: (full.subjects?.length ? full.subjects : [full.subject || 'maths']) as ExamSubject[],
        maxAttempts: full.maxAttempts,
        duration: full.duration,
        totalQuestions: full.totalQuestions,
        totalMarks: full.totalMarks,
        instructions: full.instructions || '',
        startDate: toLocalDatetime(full.startDate),
        endDate: toLocalDatetime(full.endDate),
        board: full.board,
        isSchoolSpecific: Boolean(full.isSchoolSpecific),
        isAllBoards: Boolean(full.isAllBoards),
        audienceMode: full.audienceMode || (full.isSchoolSpecific ? 'schools' : 'all'),
        targetStates: full.targetStates || [],
        targetZones: full.targetZones || [],
        targetSchools: (full.targetSchools || []).map((s) =>
          typeof s === 'string' ? s : String(s._id),
        ),
      });
      setFormOpen(true);
    } catch (e) {
      toast({ title: 'Could not load exam', description: String(e), variant: 'destructive' });
    }
  };

  const saveExam = async () => {
    if (!form.title.trim()) {
      toast({ title: 'Title is required', variant: 'destructive' });
      return;
    }
    if (!form.productCode) {
      toast({ title: 'Select a product', variant: 'destructive' });
      return;
    }
    if (!form.assignedClasses.length || !form.subjects.length) {
      toast({ title: 'Select a class and a subject', variant: 'destructive' });
      return;
    }
    if (form.audienceMode === 'state' && !form.targetStates?.length) {
      toast({ title: 'Select at least one state', variant: 'destructive' });
      return;
    }
    if (form.audienceMode === 'zone' && !form.targetZones?.length) {
      toast({ title: 'Select at least one zone', variant: 'destructive' });
      return;
    }
    if (form.audienceMode === 'schools' && !form.targetSchools?.length) {
      toast({ title: 'Select at least one school', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        isSchoolSpecific: form.audienceMode !== 'all',
        targetStates: form.audienceMode === 'state' ? form.targetStates : [],
        targetZones: form.audienceMode === 'zone' ? form.targetZones : [],
        targetSchools: form.audienceMode === 'schools' ? form.targetSchools : [],
        startDate: new Date(form.startDate).toISOString(),
        endDate: new Date(form.endDate).toISOString(),
      };
      if (editing) {
        await updateExam(editing._id, payload);
        toast({ title: 'Exam updated' });
      } else {
        await createExam(payload);
        toast({ title: 'Exam created' });
      }
      setFormOpen(false);
      await loadExams();
    } catch (e) {
      toast({ title: 'Save failed', description: String(e), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const removeExam = async (exam: Exam) => {
    if (!confirm(`Delete "${exam.title}"? This cannot be undone.`)) return;
    try {
      await deleteExam(exam._id);
      toast({ title: 'Exam deleted' });
      if (selectedId === exam._id) setSelectedId(null);
      await loadExams();
    } catch (e) {
      toast({ title: 'Delete failed', description: String(e), variant: 'destructive' });
    }
  };

  const selectedProduct = products.find((p) => p.code === form.productCode) || null;
  const classOptions = getProductClassNumbers(selectedProduct);
  const subjectOptions = subjectChoices(selectedProduct, form.assignedClasses);

  const chooseProduct = (code: string) => {
    const product = products.find((p) => p.code === code) || null;
    const classes = getProductClassNumbers(product);
    const first = classes[0] ? [classes[0]] : [];
    const subjects = subjectChoices(product, first);
    setForm((f) => ({
      ...f,
      productCode: code,
      assignedClasses: first,
      subjects: subjects[0] ? [subjects[0].key] : [],
    }));
  };

  const toggleClass = (cls: string) => {
    setForm((f) => {
      const set = new Set(f.assignedClasses);
      if (set.has(cls)) set.delete(cls);
      else set.add(cls);
      const assignedClasses = [...set];
      const allowed = new Set(subjectChoices(selectedProduct, assignedClasses).map((s) => s.key));
      const subjects = f.subjects.filter((s) => allowed.has(s));
      return {
        ...f,
        assignedClasses,
        subjects: subjects.length ? subjects : subjectChoices(selectedProduct, assignedClasses).slice(0, 1).map((s) => s.key),
      };
    });
  };

  const toggleSubject = (sub: ExamSubject) => {
    setForm((f) => {
      const set = new Set(f.subjects);
      if (set.has(sub)) set.delete(sub);
      else set.add(sub);
      const next = [...set];
      return { ...f, subjects: next.length ? next : [sub] };
    });
  };

  const saveQuestion = async () => {
    if (!selectedId) return;
    const written = qForm.questionType === 'fill_blank' || qForm.questionType === 'descriptive' || qForm.questionType === 'integer';
    const choiceRows = qForm.options
      .map((text, index) => ({ text: text.trim(), file: optionImageFiles[index] || null, index }))
      .filter((row) => row.text || row.file);
    if (!written && choiceRows.length < 2) {
      toast({ title: 'At least 2 options required', description: 'Each option needs text, an image, or both.', variant: 'destructive' });
      return;
    }
    if (!qForm.questionText.trim() && questionImageFiles.length === 0 && !qForm.questionImage.trim()) {
      toast({ title: 'Add question text or at least one diagram', variant: 'destructive' });
      return;
    }
    try {
      const diagramUrls = (
        await Promise.all(questionImageFiles.map((file) => uploadQuestionImage(file)))
      ).filter(Boolean);
      if (qForm.questionImage.trim()) diagramUrls.unshift(qForm.questionImage.trim());
      const optionImages = await Promise.all(
        choiceRows.map((row) => (row.file ? uploadQuestionImage(row.file) : Promise.resolve(''))),
      );
      const options = choiceRows.map((row, i) => ({
        text: row.text || `Option ${String.fromCharCode(65 + i)}`,
        image: optionImages[i] || undefined,
        isCorrect:
          qForm.questionType === 'multiple'
            ? qForm.correctIndices.includes(row.index)
            : row.index === qForm.correctIndex,
      }));
      let correctAnswer: string | string[] = '';
      if (qForm.questionType === 'integer' || qForm.questionType === 'fill_blank') {
        correctAnswer = (qForm.questionType === 'fill_blank' ? qForm.blankAnswer : qForm.integerAnswer).trim();
      } else if (qForm.questionType === 'descriptive') {
        correctAnswer = '';
      } else if (qForm.questionType === 'multiple') {
        correctAnswer = options.filter((opt) => opt.isCorrect).map((opt) => opt.text);
      } else {
        correctAnswer = options.find((opt) => opt.isCorrect)?.text || options[0]?.text || '';
      }
      await addExamQuestion(selectedId, {
        questionText: qForm.questionText,
        questionImage: diagramUrls[0] || undefined,
        questionImages: diagramUrls,
        questionType: qForm.questionType,
        subject: qForm.subject,
        marks: qForm.marks,
        negativeMarks: qForm.negativeMarks,
        explanation: qForm.explanation,
        options,
        correctAnswer,
      });
      toast({ title: 'Question added' });
      setQuestionImageFiles([]);
      setOptionImageFiles([null, null, null, null]);
      setQuestionOpen(false);
      await loadQuestions(selectedId);
      await loadExams();
    } catch (e) {
      toast({ title: 'Failed to add question', description: String(e), variant: 'destructive' });
    }
  };

  const handleBulkUpload = async (file: File) => {
    if (!selectedId) return;
    if (csvImportSubjects.length === 0) {
      toast({
        title: 'Select at least one subject',
        description: 'Choose which subjects to import from the CSV.',
        variant: 'destructive',
      });
      return;
    }
    try {
      const result = await bulkUploadExamQuestions(selectedId, file, {
        importSubjects: csvImportSubjects,
      });
      const imported = result.created ?? result.count ?? 0;
      const skipped =
        result.skippedSubjects && result.skippedSubjects > 0
          ? `\n\n${result.skippedSubjects} row(s) skipped (subject not selected).`
          : '';
      const errorPreview =
        result.errors && result.errors.length > 0
          ? `\n\nSkipped/failed rows:\n${result.errors.slice(0, 8).join('\n')}${
              result.errors.length > 8 ? `\n…and ${result.errors.length - 8} more` : ''
            }`
          : '';
      toast({
        title: result.errors?.length ? 'Bulk upload partial' : 'Bulk upload complete',
        description: `${imported} question(s) imported (${csvImportSubjects.join(', ')})${skipped}${errorPreview}`,
        variant: result.errors?.length ? 'destructive' : 'default',
      });
      await loadQuestions(selectedId);
      await loadExams();
    } catch (e) {
      toast({ title: 'Bulk upload failed', description: String(e), variant: 'destructive' });
    }
  };

  const toggleCsvImportSubject = (subject: ExamSubject) => {
    setCsvImportSubjects((prev) => {
      const set = new Set(prev);
      if (set.has(subject)) set.delete(subject);
      else set.add(subject);
      const next = [...set] as ExamSubject[];
      return next.length ? next : prev;
    });
  };

  const handlePaperUpload = async (file: File) => {
    if (!selectedId) return;
    try {
      await uploadExamPaper(selectedId, file);
      toast({ title: 'Question paper uploaded', description: 'Students can open it during the exam.' });
      await loadExams();
    } catch (e) {
      toast({ title: 'Paper upload failed', description: String(e), variant: 'destructive' });
    }
  };

  const handlePdfUpload = async (file: File) => {
    if (!selectedId) return;
    try {
      toast({ title: 'Extracting questions from PDF…', description: 'This may take a minute.' });
      const result = await convertPdfToQuestions(selectedId, file);
      toast({ title: 'PDF converted', description: `${result.count ?? ''} questions extracted` });
      await loadQuestions(selectedId);
      await loadExams();
    } catch (e) {
      toast({ title: 'PDF conversion failed', description: String(e), variant: 'destructive' });
    }
  };

  return (
    <SuperAdminInnerPage>
      {productsError ? <LoadError className="mb-4" message={productsError} onRetry={() => void loadProducts()} /> : null}
      <ExamPerformanceReports />
      <div className={cn('mb-4 flex flex-col gap-3 sm:flex-row sm:items-center', desktopApp ? 'sm:justify-end' : 'sm:justify-between')}>
        {!desktopApp ? (
          <div>
            <h2 className="text-lg font-bold text-slate-900">Exam management</h2>
            <p className="text-sm text-slate-500">Create an exam for a product, class, and subject. Only students with that product can take it.</p>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className={SA_BTN_OUTLINE} onClick={() => void loadExams()}>
            <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button type="button" className={SA_BTN_PRIMARY} onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />
            New exam
          </Button>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card className="rounded-2xl border-slate-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-5 w-5 text-[var(--brand-emerald-strong)]" />
              All exams ({exams.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
              </div>
            ) : exams.length === 0 ? (
              <SuperAdminEmptyState
                icon={ClipboardCheck}
                title="No exams yet"
                description="Create your first exam to assign questions and publish to schools."
                action={
                  <Button type="button" className={SA_BTN_PRIMARY} onClick={openCreate}>
                    Create exam
                  </Button>
                }
              />
            ) : (
              <div className="max-h-[520px] overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead className="hidden sm:table-cell">Type</TableHead>
                      <TableHead className="hidden md:table-cell">Class</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {exams.map((exam) => (
                      <TableRow
                        key={exam._id}
                        className={cn('cursor-pointer', selectedId === exam._id && 'bg-emerald-50/60')}
                        onClick={() => setSelectedId(exam._id)}
                      >
                        <TableCell>
                          <div className="font-medium text-slate-900">{exam.title}</div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <Badge variant="secondary">{examTypeLabel(exam.examType)}</Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-slate-600">
                          <div>{exam.productCode || 'No product'}</div>
                          <div>{getExamClassStrings(exam).join(', ')}</div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openEdit(exam);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-red-600"
                            onClick={(e) => {
                              e.stopPropagation();
                              void removeExam(exam);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {selectedExam ? `Questions — ${selectedExam.title}` : 'Select an exam'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!selectedExam ? (
              <p className="py-12 text-center text-sm text-slate-500">
                Select an exam from the list to manage questions.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-900">
                    Step 1 — select subject(s) to import from CSV
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {examSubjectList.map((sub) => {
                      const active = csvImportSubjects.includes(sub);
                      const label = EXAM_SUBJECTS.find((s) => s.value === sub)?.label ?? sub;
                      return (
                        <Button
                          key={sub}
                          type="button"
                          size="sm"
                          variant={active ? 'default' : 'outline'}
                          className={cn(
                            'h-8 rounded-full text-xs',
                            active ? SA_BTN_PRIMARY : 'border-amber-300 bg-white',
                          )}
                          onClick={() => toggleCsvImportSubject(sub)}
                        >
                          {label}
                          {active ? ' ✓' : ''}
                        </Button>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-xs text-amber-900/80">
                    {csvImportSubjects.length === 0
                      ? 'Tap subject(s) above, then upload CSV. Rows with other subjects are skipped.'
                      : `Will import only "${csvImportSubjects.join('", "')}" rows from the CSV.`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" className={SA_BTN_PRIMARY} onClick={() => setQuestionOpen(true)}>
                    <Plus className="mr-1 h-4 w-4" />
                    Add question
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={SA_BTN_OUTLINE}
                    onClick={downloadExamQuestionsCsvTemplate}
                  >
                    <CloudDownload className="mr-1 h-4 w-4" />
                    CSV template
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={SA_BTN_OUTLINE}
                    onClick={() => {
                      if (csvImportSubjects.length === 0) {
                        toast({
                          title: 'Select subjects first',
                          description: 'Choose which subject(s) to import in Step 1 above.',
                          variant: 'destructive',
                        });
                        return;
                      }
                      csvRef.current?.click();
                    }}
                  >
                    <FileSpreadsheet className="mr-1 h-4 w-4" />
                    CSV / XLSX
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={SA_BTN_OUTLINE}
                    onClick={() => pdfRef.current?.click()}
                  >
                    <FileText className="mr-1 h-4 w-4" />
                    PDF questions
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={SA_BTN_OUTLINE}
                    onClick={() => paperRef.current?.click()}
                  >
                    <FileText className="mr-1 h-4 w-4" />
                    Question paper
                  </Button>
                  <input
                    ref={csvRef}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBulkUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={pdfRef}
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePdfUpload(f);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={paperRef}
                    type="file"
                    accept=".pdf,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePaperUpload(f);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-slate-500">Duration</div>
                    <div className="font-semibold">{selectedExam.duration} min</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-slate-500">Questions</div>
                    <div className="font-semibold">{questions.length}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-slate-500">Max attempts</div>
                    <div className="font-semibold">{selectedExam.maxAttempts}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="text-slate-500">Marks</div>
                    <div className="font-semibold">{selectedExam.totalMarks}</div>
                  </div>
                </div>

                {questionsLoading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
                  </div>
                ) : questions.length === 0 ? (
                  <SuperAdminEmptyState
                    icon={Upload}
                    title="No questions"
                    description="Add questions manually or upload CSV/XLSX/PDF."
                  />
                ) : (
                  <div className="max-h-[480px] space-y-2 overflow-y-auto">
                    {questions.map((q, i) => {
                      const displayOptions =
                        q.questionType !== 'integer'
                          ? normalizeQuestionOptions(q.options, q.correctAnswer)
                          : [];
                      return (
                      <div
                        key={q._id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-white p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap gap-1">
                            <Badge variant="outline">Q{i + 1}</Badge>
                            <Badge variant="secondary">{q.questionType}</Badge>
                            <Badge variant="secondary">{q.subject}</Badge>
                            <Badge variant="secondary">{q.marks}m</Badge>
                          </div>
                          <p className="text-sm text-slate-800">
                            {q.questionText || '(image question)'}
                          </p>
                          {(q.questionImages?.length ? q.questionImages : q.questionImage ? [q.questionImage] : []).map((src) => (
                            <img key={src} src={src} alt="" className="mt-2 max-h-40 rounded-lg object-contain" />
                          ))}
                          {displayOptions.length > 0 ? (
                            <ul className="mt-2 space-y-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-700">
                              {displayOptions.map((opt) => (
                                <li
                                  key={opt.label}
                                  className={cn(
                                    opt.isCorrect && 'font-semibold text-emerald-700',
                                  )}
                                >
                                  {opt.label}. {opt.text}
                                  {opt.image ? ' · image' : ''}
                                  {opt.isCorrect ? ' ✓' : ''}
                                  {opt.image ? (
                                    <img src={opt.image} alt="" className="mt-1 max-h-24 rounded object-contain" />
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : q.questionType !== 'integer' ? (
                            <p className="mt-1 text-xs italic text-amber-700">No options stored for this question.</p>
                          ) : null}
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="shrink-0 text-red-600"
                          onClick={() => {
                            if (!selectedId) return;
                            if (!confirm('Delete this question?')) return;
                            void deleteExamQuestion(selectedId, q._id)
                              .then(() => loadQuestions(selectedId))
                              .catch((e) =>
                                toast({ title: 'Delete failed', description: String(e), variant: 'destructive' }),
                              );
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    );
                    })}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Create / Edit exam dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setSchoolSearch('');
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit exam' : 'Create exam'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Exam type</Label>
              <Select value={form.examType} onValueChange={(v) => setForm({ ...form, examType: v as ExamType })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXAM_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Product</Label>
              <Select value={form.productCode || undefined} onValueChange={chooseProduct}>
                <SelectTrigger><SelectValue placeholder="Select a product" /></SelectTrigger>
                <SelectContent>
                  {products.map((product) => (
                    <SelectItem key={product.code} value={product.code}>
                      {product.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{selectedProduct && productStructureSlotLabel(selectedProduct, '1').startsWith('Level') ? 'Levels' : 'Classes'}</Label>
              {!form.productCode ? (
                <p className="text-sm text-slate-500">Select a product to see its classes.</p>
              ) : classOptions.length === 0 ? (
                <p className="text-sm text-slate-500">This product has no classes or levels yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {classOptions.map((c) => (
                    <label key={c} className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={form.assignedClasses.includes(c)} onCheckedChange={() => toggleClass(c)} />
                      {productStructureSlotLabel(selectedProduct, c)}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Subjects</Label>
              {!form.productCode ? (
                <p className="text-sm text-slate-500">Select a product and class to see its subjects.</p>
              ) : subjectOptions.length === 0 ? (
                <p className="text-sm text-slate-500">This class has no subjects yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {subjectOptions.map((s) => (
                    <label key={s.key} className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={form.subjects.includes(s.key)} onCheckedChange={() => toggleSubject(s.key)} />
                      {s.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Duration (minutes)</Label>
                <Input type="number" min={1} value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })} />
              </div>
              <div className="space-y-2">
                <Label>Max attempts</Label>
                <Input type="number" min={1} value={form.maxAttempts} onChange={(e) => setForm({ ...form, maxAttempts: Number(e.target.value) })} />
              </div>
              <div className="space-y-2">
                <Label>Total questions (planned)</Label>
                <Input type="number" min={0} value={form.totalQuestions} onChange={(e) => setForm({ ...form, totalQuestions: Number(e.target.value) })} />
              </div>
              <div className="space-y-2">
                <Label>Total marks</Label>
                <Input type="number" min={0} value={form.totalMarks} onChange={(e) => setForm({ ...form, totalMarks: Number(e.target.value) })} />
              </div>
              <div className="space-y-2">
                <Label>Start date and time</Label>
                <Input type="datetime-local" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
                <p className="text-xs text-slate-500">Students are notified one day before this time, and again when the exam starts.</p>
              </div>
              <div className="space-y-2">
                <Label>End date and time</Label>
                <Input type="datetime-local" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Send exam to</Label>
              <div className="flex flex-wrap gap-2">
                {([
                  ['all', 'All schools'],
                  ['state', 'State'],
                  ['zone', 'Zone'],
                  ['schools', 'Schools'],
                ] as const).map(([id, label]) => (
                  <Button
                    key={id}
                    type="button"
                    size="sm"
                    variant={form.audienceMode === id ? 'default' : 'outline'}
                    onClick={() => setForm((f) => ({ ...f, audienceMode: id, isSchoolSpecific: id !== 'all' }))}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Zone lists every zone and district saved on a school. Choose one state, one zone, or any number of schools.
              </p>
              {form.audienceMode === 'state' && (
                <div className="flex flex-wrap gap-2 rounded-xl border p-3">
                  {stateOptions.length === 0 ? (
                    <p className="text-sm text-slate-500">No school states yet.</p>
                  ) : stateOptions.map((state) => (
                    <label key={state} className="flex items-center gap-1.5 text-sm">
                      <Checkbox
                        checked={form.targetStates?.some((item) => item.toLowerCase() === state.toLowerCase())}
                        onCheckedChange={() => {
                          setForm((f) => {
                            const current = f.targetStates || [];
                            const exists = current.some((item) => item.toLowerCase() === state.toLowerCase());
                            return {
                              ...f,
                              targetStates: exists
                                ? current.filter((item) => item.toLowerCase() !== state.toLowerCase())
                                : [...current, state],
                            };
                          });
                        }}
                      />
                      {state}
                    </label>
                  ))}
                </div>
              )}
              {form.audienceMode === 'zone' && (
                <div className="flex flex-wrap gap-2 rounded-xl border p-3">
                  {zoneOptions.length === 0 ? (
                    <p className="text-sm text-slate-500">No zones yet. Add a zone when creating a school.</p>
                  ) : zoneOptions.map((zone) => (
                    <label key={zone} className="flex items-center gap-1.5 text-sm">
                      <Checkbox
                        checked={form.targetZones?.some((item) => item.toLowerCase() === zone.toLowerCase())}
                        onCheckedChange={() => {
                          setForm((f) => {
                            const current = f.targetZones || [];
                            const exists = current.some((item) => item.toLowerCase() === zone.toLowerCase());
                            return {
                              ...f,
                              targetZones: exists
                                ? current.filter((item) => item.toLowerCase() !== zone.toLowerCase())
                                : [...current, zone],
                            };
                          });
                        }}
                      />
                      {zone}
                    </label>
                  ))}
                </div>
              )}
              {form.audienceMode === 'schools' && (
                <div className="space-y-2 rounded-xl border p-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={schoolSearch}
                      onChange={(e) => setSchoolSearch(e.target.value)}
                      placeholder="Search schools by name, zone, or state…"
                      className="pl-9"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      {filteredSchools.length} of {schools.length} schools
                      {form.targetSchools?.length ? ` · ${form.targetSchools.length} selected` : ''}
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setForm((f) => {
                          const visible = filteredSchools.map((s) => s._id);
                          const selected = new Set(f.targetSchools || []);
                          const allVisible = visible.every((id) => selected.has(id));
                          if (allVisible) visible.forEach((id) => selected.delete(id));
                          else visible.forEach((id) => selected.add(id));
                          return { ...f, targetSchools: Array.from(selected) };
                        });
                      }}
                    >
                      {filteredSchools.length > 0 && filteredSchools.every((s) => form.targetSchools?.includes(s._id)) ? 'Clear shown' : 'Select shown'}
                    </Button>
                  </div>
                  <div className="max-h-40 overflow-y-auto">
                    {filteredSchools.length === 0 ? (
                      <p className="py-2 text-sm text-slate-500">
                        {schoolSearch.trim() ? 'No schools match your search.' : 'No schools available.'}
                      </p>
                    ) : (
                      filteredSchools.map((s) => (
                        <div key={s._id} className="flex items-center gap-2 py-1 text-sm">
                          <Checkbox
                            id={`exam-school-${s._id}`}
                            checked={form.targetSchools?.includes(s._id)}
                            onCheckedChange={() => {
                              setForm((f) => {
                                const set = new Set(f.targetSchools || []);
                                if (set.has(s._id)) set.delete(s._id);
                                else set.add(s._id);
                                return { ...f, targetSchools: Array.from(set) };
                              });
                            }}
                          />
                          <label htmlFor={`exam-school-${s._id}`} className="cursor-pointer flex-1">
                            {s.schoolName || s.fullName || s.email}
                            <span className="ml-2 text-xs text-slate-500">
                              {[schoolZone(s), schoolState(s)].filter(Boolean).join(' · ')}
                            </span>
                          </label>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Instructions</Label>
              <Textarea value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="button" className={SA_BTN_PRIMARY} disabled={saving} onClick={() => void saveExam()}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {editing ? 'Save changes' : 'Create exam'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add question dialog */}
      <Dialog open={questionOpen} onOpenChange={setQuestionOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add question</DialogTitle>
          </DialogHeader>
          <Tabs defaultValue="manual">
            <TabsList className="grid w-full grid-cols-1">
              <TabsTrigger value="manual">Manual entry</TabsTrigger>
            </TabsList>
            <TabsContent value="manual" className="space-y-3 pt-2">
              <div className="space-y-2">
                <Label>Question</Label>
                <Textarea
                  value={qForm.questionText}
                  onChange={(e) => setQForm({ ...qForm, questionText: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label>Diagrams (optional)</Label>
                <Input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []);
                    setQuestionImageFiles((prev) => [...prev, ...picked].slice(0, 4));
                    e.target.value = '';
                  }}
                />
                <p className="text-xs text-slate-500">Add one or two diagrams for this question. Up to 4.</p>
                {questionImageFiles.map((file, index) => (
                  <div key={`${file.name}-${index}`} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="truncate">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setQuestionImageFiles((prev) => prev.filter((_, i) => i !== index))}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select
                    value={qForm.questionType}
                    onValueChange={(v) => setQForm({ ...qForm, questionType: v as QuestionType })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mcq">Choose one</SelectItem>
                      <SelectItem value="multiple">Multiple choice</SelectItem>
                      <SelectItem value="fill_blank">Fill in the blanks</SelectItem>
                      <SelectItem value="integer">Numerical</SelectItem>
                      <SelectItem value="descriptive">Descriptive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Subject</Label>
                  <Select value={qForm.subject} onValueChange={(v) => setQForm({ ...qForm, subject: v as ExamSubject })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {examSubjectList.map((sub) => (
                        <SelectItem key={sub} value={sub}>
                          {EXAM_SUBJECTS.find((s) => s.value === sub)?.label ?? sub}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {qForm.questionType === 'integer' || qForm.questionType === 'fill_blank' ? (
                <div className="space-y-2">
                  <Label>{qForm.questionType === 'fill_blank' ? 'Correct answer' : 'Correct numerical answer'}</Label>
                  <Input
                    value={qForm.questionType === 'fill_blank' ? qForm.blankAnswer : qForm.integerAnswer}
                    onChange={(e) => setQForm(qForm.questionType === 'fill_blank'
                      ? { ...qForm, blankAnswer: e.target.value }
                      : { ...qForm, integerAnswer: e.target.value })}
                  />
                </div>
              ) : qForm.questionType === 'descriptive' ? (
                <p className="text-sm text-slate-500">Descriptive answers are marked by an admin after the exam.</p>
              ) : (
                <div className="space-y-2">
                  <Label>{qForm.questionType === 'multiple' ? 'Options · tick every correct answer' : 'Options · tick the correct answer'}</Label>
                  {qForm.options.map((opt, i) => (
                    <div key={i} className="space-y-1 rounded-lg border border-slate-100 p-2">
                      <div className="flex items-center gap-2">
                        {qForm.questionType === 'multiple' ? (
                          <Checkbox
                            checked={qForm.correctIndices.includes(i)}
                            onCheckedChange={() => {
                              setQForm((f) => {
                                const set = new Set(f.correctIndices);
                                if (set.has(i)) set.delete(i);
                                else set.add(i);
                                return { ...f, correctIndices: [...set] };
                              });
                            }}
                          />
                        ) : (
                          <input
                            type="radio"
                            name="correct"
                            checked={qForm.correctIndex === i}
                            onChange={() => setQForm({ ...qForm, correctIndex: i })}
                          />
                        )}
                        <Input
                          value={opt}
                          placeholder={`Option ${i + 1}`}
                          onChange={(e) => {
                            const options = [...qForm.options];
                            options[i] = e.target.value;
                            setQForm({ ...qForm, options });
                          }}
                        />
                      </div>
                      <Input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          setOptionImageFiles((prev) => {
                            const next = [...prev];
                            next[i] = file;
                            return next;
                          });
                        }}
                      />
                      {optionImageFiles[i] ? (
                        <p className="text-xs text-slate-500">{optionImageFiles[i]?.name}</p>
                      ) : (
                        <p className="text-xs text-slate-400">Optional image for this option</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Marks</Label>
                  <Input type="number" min={0} value={qForm.marks} onChange={(e) => setQForm({ ...qForm, marks: Number(e.target.value) })} />
                </div>
                <div className="space-y-2">
                  <Label>Negative marks</Label>
                  <Input type="number" min={0} value={qForm.negativeMarks} onChange={(e) => setQForm({ ...qForm, negativeMarks: Number(e.target.value) })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Explanation (optional)</Label>
                <Textarea value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} rows={2} />
              </div>
            </TabsContent>
          </Tabs>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setQuestionOpen(false)}>Cancel</Button>
            <Button type="button" className={SA_BTN_PRIMARY} onClick={() => void saveQuestion()}>Add question</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SuperAdminInnerPage>
  );
}
