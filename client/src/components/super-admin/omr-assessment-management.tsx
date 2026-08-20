import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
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
import {
  fetchProducts,
  getProductCatalogTags,
  getSubjectsForClass,
  SUBJECT_PRESETS,
  type Product,
} from '@/lib/products';
import {
  downloadOmrAnswerKeyTemplate,
  omrResultsToCsv,
  OMR_PROGRAM_LABELS,
  OMR_TEST_NAME_LABELS,
  parseAnswerKeyCsvClient,
  questionsToCsv,
  saCreateOmrAssessment,
  saDeleteOmrAssessment,
  saImportOmrAnswerKeyFile,
  saListOmrAssessments,
  saListOmrResults,
  saUpdateOmrAssessment,
  saUploadOmrQuestionPaper,
  subjectsFromOmrResults,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSheetResult,
} from '@/lib/omr-api';
import { downloadTextFile } from '@/lib/download-text-file';
import {
  academicStreamLabel,
  buildOmrAssignmentOptions,
  isAcademicStreamCode,
  normalizeAcademicStream,
} from '@/lib/academic-streams';
import { normalizeProductGroup } from '@/lib/product-groups';

type Mode = 'list' | 'form' | 'results';

type FormState = {
  name: string;
  examName: string;
  program: string;
  testName: string;
  productCode: string;
  /** Catalog tag: academic stream code (MPC…) or individual subject name. */
  assignmentTag: string;
  classNumber: string;
  examDate: string;
  durationMinutes: string;
  totalMarks: string;
  questions: OmrQuestion[];
  keyFileName: string;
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
    questions: [],
    keyFileName: '',
  };
}

function isProgramStyleGroup(product?: Product | null): boolean {
  const group = normalizeProductGroup(product?.productGroup);
  return group === 'Risers' || group === 'Winners' || group === 'Prime';
}

function assignmentTagFromRow(row: OmrAssessment): string {
  const stream = normalizeAcademicStream(row.stream);
  if (stream && isAcademicStreamCode(stream)) return stream;
  const subject = String(row.subject || '').trim();
  if (subject && subject.toUpperCase() !== 'GENERAL') return subject;
  return stream || '';
}

export default function OmrAssessmentManagement() {
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>('list');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<OmrAssessment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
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

  const productGroupsForSelect = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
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

  const resultSubjects = useMemo(
    () =>
      subjectsFromOmrResults(
        results,
        selected?.questions?.map((q) => q.subject || '').filter(Boolean) ||
          (selected?.subject ? [selected.subject] : []),
      ),
    [results, selected],
  );

  const assignmentOptions = useMemo(() => {
    const catalog = [
      ...getSubjectsForClass(selectedProduct, form.classNumber),
      ...getProductCatalogTags(selectedProduct),
    ];
    const programStyle = isProgramStyleGroup(selectedProduct);
    const opts = buildOmrAssignmentOptions(catalog, {
      includeStreamFallback: programStyle,
      subjectFallback: SUBJECT_PRESETS,
    });
    const tag = form.assignmentTag.trim();
    if (tag && !opts.some((o) => o.value.toLowerCase() === tag.toLowerCase())) {
      opts.push({
        value: tag,
        label: isAcademicStreamCode(tag) ? academicStreamLabel(tag) : tag,
        kind: isAcademicStreamCode(tag) ? 'stream' : 'subject',
      });
    }
    return opts;
  }, [selectedProduct, form.classNumber, form.assignmentTag]);

  const assignmentLabel = (value: string) => {
    const hit = assignmentOptions.find((o) => o.value === value);
    if (hit) return hit.label;
    return isAcademicStreamCode(value) ? academicStreamLabel(value) : value;
  };

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [list, prods] = await Promise.all([
        saListOmrAssessments(),
        fetchProducts().catch(() => [] as Product[]),
      ]);
      setRows(list);
      setProducts(prods);
      setForm((f) => ({
        ...f,
        productCode: f.productCode || prods[0]?.code || '',
      }));
    } catch (e) {
      toast({
        title: 'Failed to load',
        description: e instanceof Error ? e.message : 'Could not load OMR assessments',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openCreate = () => {
    setSelected(null);
    setPendingPaperFile(null);
    setForm(emptyForm(products[0]?.code || ''));
    setMode('form');
  };

  const openEdit = (row: OmrAssessment) => {
    setSelected(row);
    setPendingPaperFile(null);
    setForm({
      name: row.name || '',
      examName: row.examName || '',
      program: row.program || '',
      testName: row.testName || '',
      productCode: row.productCode || '',
      assignmentTag: assignmentTagFromRow(row),
      classNumber: row.classNumber || '',
      examDate: row.examDate ? String(row.examDate).slice(0, 10) : '',
      durationMinutes: String(row.durationMinutes || 30),
      totalMarks: String(row.totalMarks || 0),
      questions: row.questions || [],
      keyFileName: row.questions?.length ? `Saved key (${row.questions.length} Q)` : '',
    });
    setMode('form');
  };

  const openResults = async (row: OmrAssessment) => {
    setSelected(row);
    setBusy(true);
    try {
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

  const downloadResultsCsv = async () => {
    if (!results.length) return;
    const filename = `${(selected?.name || 'omr-results').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`;
    const csv = omrResultsToCsv(results, {
      assessmentName: selected?.name,
      subjects: resultSubjects,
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
    if (!form.assignmentTag.trim()) {
      toast({
        title: 'Missing stream / subject',
        description: 'Select a stream or subject for this question paper',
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
    const qs =
      form.questions.length > 0
        ? form.questions
        : Array.from({ length: 1 }, (_, i) => ({
            number: i + 1,
            correctAnswers: ['A'],
            marks: 1,
            negativeMarks: 0,
          }));
    const tag = form.assignmentTag.trim();
    const streamCode = isAcademicStreamCode(tag) ? normalizeAcademicStream(tag) : '';
    const body = {
      name: form.name.trim(),
      examName: form.examName.trim() || undefined,
      program: form.program.trim() || undefined,
      testName: form.testName.trim() || undefined,
      stream: streamCode || '',
      productCode: form.productCode,
      productName: product?.name,
      classNumber: form.classNumber.trim(),
      subject: tag || 'General',
      examDate: form.examDate.trim() || undefined,
      durationMinutes: Number(form.durationMinutes) || 30,
      totalQuestions: qs.length,
      totalMarks: Number(form.totalMarks) || 0,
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
            <h2 className="text-xl font-bold text-slate-900">OMR Results</h2>
            <p className="text-sm text-slate-500">
              {selected?.name || 'Assessment'} — scanned sheets with subject-wise marks
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void downloadResultsCsv()}
              disabled={!results.length}
            >
              <Download className="mr-2 h-4 w-4" />
              Download CSV
            </Button>
            <Button variant="outline" onClick={() => setMode('list')}>
              Back to list
            </Button>
          </div>
        </div>
        {results.length === 0 ? (
          <p className="text-sm text-slate-500">No scanned sheets yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Roll</th>
                  {resultSubjects.map((subject) => (
                    <th key={subject} className="px-3 py-2">
                      {subject}
                    </th>
                  ))}
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2">%</th>
                  <th className="px-3 py-2">Ranks</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-3 py-2">{r.studentName || r.rollNumber || 'Sheet'}</td>
                    <td className="px-3 py-2">{r.rollNumber || '—'}</td>
                    {resultSubjects.map((subject) => {
                      const marks = r.subjectMarks?.[subject];
                      return (
                        <td key={subject} className="px-3 py-2">
                          {marks ? `${marks.obtained}/${marks.total}` : '—'}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      {r.marksObtained ?? 0}/{r.totalMarks ?? 0}
                    </td>
                    <td className="px-3 py-2">{r.percentage ?? 0}%</td>
                    <td className="px-3 py-2 text-slate-500">
                      sec {r.rankSection ?? '-'} · class {r.rankClass ?? '-'} · school{' '}
                      {r.rankSchool ?? '-'}
                    </td>
                    <td className="px-3 py-2">{r.status}</td>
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
              <Label>Exam Name</Label>
              <Input
                value={form.examName}
                onChange={(e) => setForm({ ...form, examName: e.target.value })}
                placeholder="OT-1"
              />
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
          <h3 className="text-base font-bold text-slate-900">Program / product &amp; subject</h3>
          <p className="text-xs text-slate-500">
            Pick any product (IIT programs or individual-subject products). Then choose a stream
            combination or a catalog subject from that product.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Program / product</Label>
              <Select
                value={form.productCode}
                onValueChange={(code) =>
                  setForm({ ...form, productCode: code, assignmentTag: '' })
                }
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
              <Label>Stream or subject</Label>
              <Select
                value={form.assignmentTag || undefined}
                onValueChange={(assignmentTag) => setForm({ ...form, assignmentTag })}
                disabled={!form.productCode}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      form.productCode
                        ? assignmentOptions.length
                          ? 'Select stream or subject'
                          : 'No catalog tags on this product'
                        : 'Select a program / product first'
                    }
                  />
                </SelectTrigger>
                <SelectContent className="z-[200] max-h-72 bg-white text-slate-900">
                  {assignmentOptions.some((o) => o.kind === 'stream') ? (
                    <SelectGroup>
                      <SelectLabel>Streams</SelectLabel>
                      {assignmentOptions
                        .filter((o) => o.kind === 'stream')
                        .map((opt) => (
                          <SelectItem key={`stream:${opt.value}`} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  ) : null}
                  {assignmentOptions.some((o) => o.kind === 'subject') ? (
                    <SelectGroup>
                      <SelectLabel>Subjects</SelectLabel>
                      {assignmentOptions
                        .filter((o) => o.kind === 'subject')
                        .map((opt) => (
                          <SelectItem key={`subject:${opt.value}`} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  ) : null}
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
              <Label>Sheet Program bubble</Label>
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
              <Label>Sheet Test Name bubble</Label>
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
          </div>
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
            automatically receive this OMR exam when it is published. Teachers and school admins
            see it in OMR Assignments based on their school&apos;s programs and subjects — no
            manual school selection.
          </p>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">OMR Assessments</h2>
          <p className="text-sm text-slate-500">
            Create papers and upload answer keys. Schools with the selected program get access
            automatically.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Create assessment
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">
          No OMR assessments yet. Create the first one for a program.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div
              key={row.id}
              className="rounded-2xl border bg-white p-4 shadow-sm transition hover:border-slate-300"
            >
              <button type="button" className="w-full text-left" onClick={() => openEdit(row)}>
                <p className="font-bold text-slate-900">{row.name}</p>
                <p className="text-sm text-slate-500">
                  {row.productCode}
                  {row.stream
                    ? ` · ${academicStreamLabel(row.stream)}`
                    : row.subject
                      ? ` · ${row.subject}`
                      : ''}{' '}
                  · Class {row.classNumber}
                  {row.examName ? ` · ${row.examName}` : ''}
                </p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  {row.status}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {row.totalQuestions} Q · {row.totalMarks} marks · Licensed schools
                </p>
              </button>
              <div className="mt-3 flex flex-wrap gap-2">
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
      )}
    </div>
  );
}
