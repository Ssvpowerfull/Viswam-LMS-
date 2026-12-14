import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  fetchProducts,
  fetchProductCurriculum,
  provisionProductCurriculum,
  productLabel,
  getProductClassNumbers,
  getSubjectsForClass,
  normalizeClassNumber,
  updateProduct,
  type Product,
} from '@/lib/products';
import { isAbacusProductRef } from '@/lib/abacus-product';
import {
  createProductPeriod,
  createProductPeriodSubtopic,
  deleteProductPeriod,
  deleteProductPeriodSubtopic,
  fetchProductPeriods,
  periodContentIds,
  searchProductPeriodContentOptions,
  setProductPeriodSubtopicContents,
  setProductPeriodContents,
  type PeriodAssignSource,
  type PeriodContentOption,
  type PeriodSubtopic,
  type ProductPeriod,
} from '@/lib/product-periods';
import { SuperAdminEmptyState } from '@/components/super-admin/premium';
import { SA_BTN_ACCENT, SA_BTN_OUTLINE, SA_INPUT } from '@/components/super-admin/premium/sa-classes';
import {
  Loader2,
  Plus,
  Trash2,
  Clock,
  Layers2,
  ChevronDown,
  ChevronRight,
  X,
  BookOpen,
  Film,
} from 'lucide-react';

function catalogSubjectMatches(dbPlain: string, catalogName: string) {
  const a = dbPlain.toLowerCase().trim();
  const b = catalogName.toLowerCase().trim();
  if (a === b) return true;
  const alias: Record<string, string[]> = {
    maths: ['math', 'mathematics'],
    mathematics: ['maths', 'math'],
    math: ['maths', 'mathematics'],
  };
  if ((alias[b] || []).includes(a)) return true;
  if ((alias[a] || []).includes(b)) return true;
  return a.includes(b) || b.includes(a);
}

function SelectionPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-full px-3 py-2 text-sm font-medium transition-all',
        active
          ? 'bg-[var(--brand-navy)] text-white shadow-md'
          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50',
      )}
    >
      {children}
    </button>
  );
}

type PeriodEditorState = {
  selectedClass: string;
  selectedSubjectId: string | null;
  searchQ: string;
  pickExistingIds: string[];
  assignSource: PeriodAssignSource | null;
};

const emptyEditor = (): PeriodEditorState => ({
  selectedClass: '',
  selectedSubjectId: null,
  searchQ: '',
  pickExistingIds: [],
  assignSource: null,
});

export default function SuperAdminProductPeriods() {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [periods, setPeriods] = useState<ProductPeriod[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [newLabel, setNewLabel] = useState('');
  const [newSubtopicLabel, setNewSubtopicLabel] = useState('');
  const [expandedPeriodId, setExpandedPeriodId] = useState<string | null>(null);
  const [expandedSubtopicId, setExpandedSubtopicId] = useState<string | null>(null);
  const [editorByPeriod, setEditorByPeriod] = useState<Record<string, PeriodEditorState>>({});

  const [catalogClasses, setCatalogClasses] = useState<
    { _id: string; classNumber: string; label: string }[]
  >([]);
  const [subjects, setSubjects] = useState<
    { _id: string; name: string; classNumber?: string; board?: string }[]
  >([]);
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [savingPick, setSavingPick] = useState(false);
  const [existingOptions, setExistingOptions] = useState<PeriodContentOption[]>([]);
  const [searchingExisting, setSearchingExisting] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);

  const getEditor = (periodId: string): PeriodEditorState =>
    editorByPeriod[periodId] || emptyEditor();

  const patchEditor = (periodId: string, patch: Partial<PeriodEditorState>) => {
    setEditorByPeriod((prev) => ({
      ...prev,
      [periodId]: { ...getEditor(periodId), ...patch },
    }));
  };

  const [productsError, setProductsError] = useState('');
  const [productsReload, setProductsReload] = useState(0);
  useEffect(() => {
    setProductsError('');
    fetchProducts({ strict: true })
      .then((list) => {
        setProducts(list);
        if (list.length && !productCode) setProductCode(list[0].code);
      })
      .catch((err) => setProductsError(loadErrorMessage(err, 'products')));
  }, [productsReload]);

  const syncCurriculum = useCallback(async (code: string) => {
    if (!code) {
      setCatalogClasses([]);
      setSubjects([]);
      return;
    }
    const product = products.find((p) => p.code === code);
    const classNums = product ? getProductClassNumbers(product) : [];
    setCurriculumLoading(true);
    try {
      let data = await fetchProductCurriculum(code);
      const existingClassNums = new Set(
        (data?.classes || []).map((c) => normalizeClassNumber(String(c.classNumber))),
      );
      const needsProvision =
        classNums.length > 0 &&
        classNums.some((n) => !existingClassNums.has(normalizeClassNumber(n)));
      // Abacus: never run a full provision-on-open — alignment used to deactivate
      // already-assigned level rows and disable Assign until they were set up again.
      const skipProvision = isAbacusProductRef(code, product?.name);
      if (needsProvision && !skipProvision) {
        await provisionProductCurriculum(code, { classNumbers: classNums });
        data = await fetchProductCurriculum(code);
      }
      if (data) {
        setCatalogClasses(data.classes);
        setSubjects(data.subjects);
      }
    } finally {
      setCurriculumLoading(false);
    }
  }, [products]);

  const loadPeriods = useCallback(async () => {
    if (!productCode) {
      setPeriods([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      setPeriods(await fetchProductPeriods(productCode));
    } catch (err) {
      setPeriods([]);
      setLoadError(loadErrorMessage(err, 'periods'));
    } finally {
      setLoading(false);
    }
  }, [productCode]);

  useEffect(() => {
    if (productCode) {
      syncCurriculum(productCode);
      setExpandedPeriodId(null);
      setExpandedSubtopicId(null);
      setEditorByPeriod({});
    }
  }, [productCode, syncCurriculum]);

  useEffect(() => {
    loadPeriods();
  }, [loadPeriods]);

  const expandedPeriod = useMemo(
    () => periods.find((p) => p.id === expandedPeriodId) || null,
    [periods, expandedPeriodId],
  );

  const expandedSubtopic = useMemo(
    () => expandedPeriod?.subtopics?.find((st) => st.id === expandedSubtopicId) || null,
    [expandedPeriod, expandedSubtopicId],
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode),
    [products, productCode],
  );

  const useSubtopics = !!selectedProduct?.periodUseSubtopics;

  const editor = expandedPeriodId ? getEditor(expandedPeriodId) : emptyEditor();

  useEffect(() => {
    const subtopicReady = useSubtopics ? !!expandedSubtopicId : true;
    if (
      !expandedPeriodId ||
      !subtopicReady ||
      !productCode ||
      !editor.assignSource ||
      !editor.selectedClass ||
      !editor.selectedSubjectId ||
      !expandedPeriod
    ) {
      setExistingOptions([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearchingExisting(true);
      try {
        const opts = await searchProductPeriodContentOptions(productCode, editor.searchQ, {
          classNumber: editor.selectedClass,
          subjectId: editor.selectedSubjectId || undefined,
          source: editor.assignSource || undefined,
        });
        const inPeriod = useSubtopics
          ? periodContentIds(expandedPeriod)
          : new Set((expandedPeriod.contents || []).map((c) => c.id));
        setExistingOptions(opts.filter((o) => !inPeriod.has(o.id)));
      } finally {
        setSearchingExisting(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [
    editor.searchQ,
    editor.assignSource,
    editor.selectedClass,
    editor.selectedSubjectId,
    expandedPeriodId,
    expandedSubtopicId,
    productCode,
    expandedPeriod,
    useSubtopics,
  ]);

  const subjectSlotsForClass = useMemo(() => {
    if (!selectedProduct || !editor.selectedClass) return [];
    const catalogNames = getSubjectsForClass(selectedProduct, editor.selectedClass);
    return catalogNames.map((name) => {
      const row = subjects.find(
        (s) =>
          String(s.classNumber) === editor.selectedClass &&
          catalogSubjectMatches(extractPlainSubjectName(s.name), name),
      );
      return { name, subjectId: row?._id };
    });
  }, [selectedProduct, editor.selectedClass, subjects]);

  const handleAddPeriod = async () => {
    if (!productCode || !newLabel.trim()) {
      toast({ title: 'Enter a period name', variant: 'destructive' });
      return;
    }
    try {
      const created = await createProductPeriod({ productCode, label: newLabel.trim() });
      setNewLabel('');
      await loadPeriods();
      if (created?.id) {
        setExpandedPeriodId(created.id);
        const firstClass = catalogClasses[0]?.classNumber || '';
        setEditorByPeriod((prev) => ({
          ...prev,
          [created.id]: {
            ...emptyEditor(),
            selectedClass: firstClass,
          },
        }));
      }
      toast({
        title: 'Period created',
        description: 'Add subtopics inside this period, then attach videos to each subtopic.',
      });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    }
  };

  const handleAddSubtopic = async (period: ProductPeriod) => {
    if (!newSubtopicLabel.trim()) {
      toast({ title: 'Enter a subtopic name', variant: 'destructive' });
      return;
    }
    try {
      const updated = await createProductPeriodSubtopic(period.id, {
        label: newSubtopicLabel.trim(),
      });
      setNewSubtopicLabel('');
      await loadPeriods();
      const createdSt = updated?.subtopics?.[updated.subtopics.length - 1];
      if (createdSt?.id) {
        setExpandedSubtopicId(createdSt.id);
        const firstClass = catalogClasses[0]?.classNumber || '';
        setEditorByPeriod((prev) => ({
          ...prev,
          [period.id]: {
            ...emptyEditor(),
            selectedClass: prev[period.id]?.selectedClass || firstClass,
          },
        }));
      }
      toast({ title: 'Subtopic created', description: 'Add videos inside this subtopic.' });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    }
  };

  const handleSavePickedExisting = async (period: ProductPeriod, subtopic: PeriodSubtopic) => {
    const ed = getEditor(period.id);
    if (!ed.pickExistingIds.length) return;
    setSavingPick(true);
    try {
      const ids = [...new Set([...subtopic.contents.map((c) => c.id), ...ed.pickExistingIds])];
      await setProductPeriodSubtopicContents(period.id, subtopic.id, productCode, ids);
      await loadPeriods();
      patchEditor(period.id, { pickExistingIds: [], assignSource: null, searchQ: '' });
      toast({ title: 'Videos added to subtopic' });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    } finally {
      setSavingPick(false);
    }
  };

  const removeFromSubtopic = async (
    period: ProductPeriod,
    subtopic: PeriodSubtopic,
    contentId: string,
  ) => {
    const ids = subtopic.contents.map((c) => c.id).filter((id) => id !== contentId);
    await setProductPeriodSubtopicContents(period.id, subtopic.id, productCode, ids);
    await loadPeriods();
    toast({ title: 'Removed from subtopic' });
  };

  const handleSavePickedExistingFlat = async (period: ProductPeriod) => {
    const ed = getEditor(period.id);
    if (!ed.pickExistingIds.length) return;
    setSavingPick(true);
    try {
      const ids = [...new Set([...period.contents.map((c) => c.id), ...ed.pickExistingIds])];
      await setProductPeriodContents(period.id, productCode, ids);
      await loadPeriods();
      patchEditor(period.id, { pickExistingIds: [], assignSource: null, searchQ: '' });
      toast({ title: 'Content added to period' });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    } finally {
      setSavingPick(false);
    }
  };

  const removeFromPeriod = async (period: ProductPeriod, contentId: string) => {
    const ids = period.contents.map((c) => c.id).filter((id) => id !== contentId);
    await setProductPeriodContents(period.id, productCode, ids);
    await loadPeriods();
    toast({ title: 'Removed from period' });
  };

  const handleTogglePeriodMode = async (enabled: boolean) => {
    if (!selectedProduct || togglingMode) return;
    setTogglingMode(true);
    setExpandedPeriodId(null);
    setExpandedSubtopicId(null);
    setEditorByPeriod({});
    try {
      const res = await updateProduct(selectedProduct.code, { periodUseSubtopics: enabled });
      if (!res.ok) {
        toast({
          title: res.message || 'Failed to update period mode',
          variant: 'destructive',
        });
        return;
      }
      setProducts((prev) =>
        prev.map((p) =>
          p.code === selectedProduct.code ? { ...p, periodUseSubtopics: enabled } : p,
        ),
      );
      toast({
        title: enabled
          ? 'Subtopic mode: Period → Subtopic → Videos'
          : 'Classic mode: Period → Videos directly',
      });
      await loadPeriods();
    } finally {
      setTogglingMode(false);
    }
  };

  const toggleExpand = (periodId: string) => {
    if (expandedPeriodId === periodId) {
      setExpandedPeriodId(null);
      setExpandedSubtopicId(null);
      return;
    }
    setExpandedPeriodId(periodId);
    setExpandedSubtopicId(null);
    const period = periods.find((p) => p.id === periodId);
    if (!editorByPeriod[periodId]) {
      const firstClass = catalogClasses[0]?.classNumber || '';
      setEditorByPeriod((prev) => ({
        ...prev,
        [periodId]: {
          ...emptyEditor(),
          selectedClass: firstClass,
          pickExistingIds: [],
        },
      }));
    }
    if (period && editorByPeriod[periodId]) {
      patchEditor(periodId, { pickExistingIds: [] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="sa-premium-panel space-y-4 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2 min-w-[200px]">
            <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Product
            </Label>
            <Select value={productCode} onValueChange={setProductCode}>
              <SelectTrigger className={cn(SA_INPUT, 'h-11 w-full sm:w-[280px]')}>
                <SelectValue placeholder="Select product" />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.code} value={p.code}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selectedProduct ? (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 max-w-md">
              <div className="min-w-0">
                <Label htmlFor="period-subtopics-toggle" className="text-sm font-semibold text-slate-800">
                  Period subtopics
                </Label>
                <p className="text-xs text-slate-600 mt-0.5">
                  {useSubtopics
                    ? 'On: Period → Subtopic → Videos'
                    : 'Off: Period → Videos directly (classic)'}
                </p>
              </div>
              <Switch
                id="period-subtopics-toggle"
                checked={useSubtopics}
                disabled={togglingMode}
                onCheckedChange={(v) => void handleTogglePeriodMode(v)}
              />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end border-t border-slate-100 pt-4">
          <div className="flex-1 space-y-1">
            <Label htmlFor="new-period-label">New period for this product</Label>
            <Input
              id="new-period-label"
              className={SA_INPUT}
              placeholder="e.g. Period 1"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleAddPeriod()}
            />
          </div>
          <Button className={SA_BTN_ACCENT} onClick={() => void handleAddPeriod()} disabled={!productCode}>
            <Plus className="h-4 w-4 mr-2" />
            Add period
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--brand-emerald-strong)]" />
        </div>
      ) : productsError ? (
        <LoadError message={productsError} onRetry={() => setProductsReload((n) => n + 1)} />
      ) : !productCode ? (
        <SuperAdminEmptyState icon={Layers2} title="Select a product" description="Choose a product above." />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => void loadPeriods()} />
      ) : periods.length === 0 ? (
        <SuperAdminEmptyState
          icon={Clock}
          title="No periods for this product yet"
          description={`Add Period 1 for ${selectedProduct?.name || productCode}, then expand it to add class content inside.`}
          action={
            <Button className={SA_BTN_ACCENT} onClick={() => setNewLabel('Period 1')}>
              <Plus className="h-4 w-4 mr-2" />
              Create Period 1
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {periods.map((period) => {
            const isOpen = expandedPeriodId === period.id;
            const ed = getEditor(period.id);

            return (
              <div
                key={period.id}
                className={cn(
                  'sa-premium-panel overflow-hidden p-0 transition-shadow',
                  isOpen && 'ring-2 ring-emerald-400/30',
                )}
              >
                <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-emerald-50/80 to-transparent">
                  <button
                    type="button"
                    className="flex flex-1 items-center gap-3 min-w-0 text-left hover:opacity-90"
                    onClick={() => toggleExpand(period.id)}
                  >
                    {isOpen ? (
                      <ChevronDown className="h-5 w-5 text-emerald-700 shrink-0" />
                    ) : (
                      <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-[var(--brand-navy)]">{period.label}</h3>
                      <p className="text-xs text-slate-500">
                        {useSubtopics
                          ? `${period.subtopics?.length || 0} subtopic${(period.subtopics?.length || 0) === 1 ? '' : 's'} · `
                          : ''}
                        {period.contents.length} item{period.contents.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="outline" className="border-emerald-200 text-emerald-800">
                      {productLabel(productCode, products)}
                    </Badge>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={async () => {
                        if (expandedPeriodId === period.id) setExpandedPeriodId(null);
                        await deleteProductPeriod(period.id);
                        toast({ title: 'Period deleted' });
                        await loadPeriods();
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {isOpen ? (
                  <div className="border-t border-slate-100 px-5 pb-5 pt-4 space-y-5">
                    {useSubtopics ? (
                      <>
                    <p className="text-sm text-slate-600">
                      Structure: <strong>Period → Subtopic → Videos</strong>. Create subtopics, then add
                      videos inside each one.
                    </p>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <Label htmlFor={`subtopic-${period.id}`}>New subtopic</Label>
                        <Input
                          id={`subtopic-${period.id}`}
                          className={SA_INPUT}
                          placeholder="e.g. Algebra basics"
                          value={newSubtopicLabel}
                          onChange={(e) => setNewSubtopicLabel(e.target.value)}
                        />
                      </div>
                      <Button type="button" className={SA_BTN_ACCENT} onClick={() => void handleAddSubtopic(period)}>
                        <Plus className="h-4 w-4 mr-2" />
                        Add subtopic
                      </Button>
                    </div>

                    {!period.subtopics?.length ? (
                      <p className="text-sm text-slate-500 rounded-lg border border-dashed border-slate-200 p-4">
                        No subtopics yet. Add one above, open it, then assign videos from Content Studio
                        or Viswam OTT.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {period.subtopics.map((st) => {
                          const stOpen =
                            expandedSubtopicId === st.id && expandedPeriodId === period.id;
                          return (
                            <div
                              key={st.id}
                              className={cn(
                                'rounded-xl border p-4',
                                stOpen ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200 bg-white',
                              )}
                            >
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 text-left"
                                onClick={() => {
                                  if (stOpen) {
                                    setExpandedSubtopicId(null);
                                  } else {
                                    setExpandedSubtopicId(st.id);
                                    if (!editorByPeriod[period.id]) {
                                      const firstClass = catalogClasses[0]?.classNumber || '';
                                      setEditorByPeriod((prev) => ({
                                        ...prev,
                                        [period.id]: { ...emptyEditor(), selectedClass: firstClass },
                                      }));
                                    }
                                  }
                                }}
                              >
                                {stOpen ? (
                                  <ChevronDown className="h-4 w-4 text-emerald-700" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-slate-400" />
                                )}
                                <span className="font-semibold text-[var(--brand-navy)]">{st.label}</span>
                                <span className="text-xs text-slate-500">
                                  · {st.contents.length} video{st.contents.length === 1 ? '' : 's'}
                                </span>
                              </button>

                              {stOpen ? (
                                <div className="mt-4 space-y-4">
                                  {st.contents.length === 0 ? (
                                    <p className="text-sm text-slate-500">No videos in this subtopic yet.</p>
                                  ) : (
                                    <ul className="space-y-2">
                                      {st.contents.map((c) => (
                                        <li
                                          key={c.id}
                                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 text-sm"
                                        >
                                          <div className="min-w-0">
                                            <span className="font-medium text-slate-900 block truncate">
                                              {c.title}
                                            </span>
                                            <span className="text-xs text-slate-500">
                                              {[c.subjectName, c.classNumber ? `Class ${c.classNumber}` : null]
                                                .filter(Boolean)
                                                .join(' · ')}
                                            </span>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="shrink-0 text-slate-500 hover:text-red-600"
                                            onClick={() => void removeFromSubtopic(period, st, c.id)}
                                          >
                                            <X className="h-4 w-4" />
                                          </Button>
                                        </li>
                                      ))}
                                    </ul>
                                  )}

                                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-4">
                                    <p className="text-sm font-semibold text-[var(--brand-navy)]">
                                      Add videos to {st.label}
                                    </p>
                                    {curriculumLoading ? (
                                      <div className="flex items-center gap-2 text-sm text-slate-500">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Loading classes…
                                      </div>
                                    ) : catalogClasses.length === 0 ? (
                                      <p className="text-sm text-slate-500">
                                        Set up classes for this product on the Products page first.
                                      </p>
                                    ) : (
                                      <>
                                        <div>
                                          <Label className="text-xs text-slate-500 mb-2 block">Class</Label>
                                          <div className="flex flex-wrap gap-2">
                                            {catalogClasses.map((c) => (
                                              <SelectionPill
                                                key={c._id}
                                                active={ed.selectedClass === c.classNumber}
                                                onClick={() =>
                                                  patchEditor(period.id, {
                                                    selectedClass: c.classNumber,
                                                    selectedSubjectId: null,
                                                    assignSource: null,
                                                    pickExistingIds: [],
                                                  })
                                                }
                                              >
                                                {c.label}
                                              </SelectionPill>
                                            ))}
                                          </div>
                                        </div>
                                        {ed.selectedClass && subjectSlotsForClass.length > 0 ? (
                                          <div>
                                            <Label className="text-xs text-slate-500 mb-2 block">Subject</Label>
                                            <div className="flex flex-wrap gap-2">
                                              {subjectSlotsForClass.map((slot) => (
                                                <SelectionPill
                                                  key={slot.name}
                                                  active={ed.selectedSubjectId === slot.subjectId}
                                                  onClick={() =>
                                                    patchEditor(period.id, {
                                                      selectedSubjectId: slot.subjectId || null,
                                                      assignSource: null,
                                                      pickExistingIds: [],
                                                    })
                                                  }
                                                >
                                                  {slot.name}
                                                </SelectionPill>
                                              ))}
                                            </div>
                                          </div>
                                        ) : null}
                                        {ed.selectedClass && ed.selectedSubjectId ? (
                                          <div className="space-y-3 pt-2 border-t border-emerald-100">
                                            <div className="flex flex-wrap gap-2">
                                              <Button
                                                type="button"
                                                variant="outline"
                                                className={cn(
                                                  SA_BTN_OUTLINE,
                                                  ed.assignSource === 'studio' &&
                                                    'border-emerald-500 bg-emerald-50 text-emerald-900',
                                                )}
                                                onClick={() =>
                                                  patchEditor(period.id, {
                                                    assignSource:
                                                      ed.assignSource === 'studio' ? null : 'studio',
                                                    pickExistingIds: [],
                                                    searchQ: '',
                                                  })
                                                }
                                              >
                                                <BookOpen className="h-4 w-4 mr-2" />
                                                Content Studio
                                              </Button>
                                              <Button
                                                type="button"
                                                variant="outline"
                                                className={cn(
                                                  SA_BTN_OUTLINE,
                                                  ed.assignSource === 'ott' &&
                                                    'border-violet-400 bg-violet-50 text-violet-900',
                                                )}
                                                onClick={() =>
                                                  patchEditor(period.id, {
                                                    assignSource: ed.assignSource === 'ott' ? null : 'ott',
                                                    pickExistingIds: [],
                                                    searchQ: '',
                                                  })
                                                }
                                              >
                                                <Film className="h-4 w-4 mr-2" />
                                                Viswam OTT
                                              </Button>
                                            </div>
                                            {ed.assignSource ? (
                                              <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                                                <Input
                                                  className={SA_INPUT}
                                                  placeholder="Search by title…"
                                                  value={ed.searchQ}
                                                  onChange={(e) =>
                                                    patchEditor(period.id, { searchQ: e.target.value })
                                                  }
                                                />
                                                <div className="max-h-48 overflow-y-auto border rounded-lg p-2">
                                                  {searchingExisting ? (
                                                    <p className="text-sm text-center py-4 text-slate-500">
                                                      Searching…
                                                    </p>
                                                  ) : existingOptions.length === 0 ? (
                                                    <p className="text-sm text-center py-4 text-slate-500">
                                                      No items found — upload in Content Studio or OTT first.
                                                    </p>
                                                  ) : (
                                                    existingOptions.map((o) => (
                                                      <label
                                                        key={o.id}
                                                        className="flex gap-2 p-2 rounded hover:bg-slate-50 cursor-pointer text-sm"
                                                      >
                                                        <input
                                                          type="checkbox"
                                                          checked={ed.pickExistingIds.includes(o.id)}
                                                          onChange={() => {
                                                            const ids = ed.pickExistingIds.includes(o.id)
                                                              ? ed.pickExistingIds.filter((x) => x !== o.id)
                                                              : [...ed.pickExistingIds, o.id];
                                                            patchEditor(period.id, { pickExistingIds: ids });
                                                          }}
                                                        />
                                                        <span className="truncate font-medium">{o.title}</span>
                                                      </label>
                                                    ))
                                                  )}
                                                </div>
                                                <Button
                                                  className={SA_BTN_ACCENT}
                                                  disabled={!ed.pickExistingIds.length || savingPick}
                                                  onClick={() => void handleSavePickedExisting(period, st)}
                                                >
                                                  Add selected to {st.label}
                                                </Button>
                                              </div>
                                            ) : null}
                                          </div>
                                        ) : null}
                                      </>
                                    )}
                                  </div>

                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="sm"
                                    onClick={async () => {
                                      await deleteProductPeriodSubtopic(period.id, st.id);
                                      if (expandedSubtopicId === st.id) setExpandedSubtopicId(null);
                                      await loadPeriods();
                                      toast({ title: 'Subtopic deleted' });
                                    }}
                                  >
                                    Delete subtopic
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-slate-600">
                          Classic layout: add content directly inside this period.
                        </p>
                        {period.contents.length === 0 ? (
                          <p className="text-sm text-slate-500 rounded-lg border border-dashed border-slate-200 p-4">
                            No content yet — pick class and subject below.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {period.contents.map((c) => (
                              <li
                                key={c.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2 text-sm"
                              >
                                <span className="font-medium truncate">{c.title}</span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => void removeFromPeriod(period, c.id)}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </li>
                            ))}
                          </ul>
                        )}
                        {curriculumLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-2">
                              {catalogClasses.map((c) => (
                                <SelectionPill
                                  key={c._id}
                                  active={ed.selectedClass === c.classNumber}
                                  onClick={() =>
                                    patchEditor(period.id, {
                                      selectedClass: c.classNumber,
                                      selectedSubjectId: null,
                                      assignSource: null,
                                      pickExistingIds: [],
                                    })
                                  }
                                >
                                  {c.label}
                                </SelectionPill>
                              ))}
                            </div>
                            {ed.selectedClass && subjectSlotsForClass.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {subjectSlotsForClass.map((slot) => (
                                  <SelectionPill
                                    key={slot.name}
                                    active={ed.selectedSubjectId === slot.subjectId}
                                    onClick={() =>
                                      patchEditor(period.id, {
                                        selectedSubjectId: slot.subjectId || null,
                                        assignSource: null,
                                        pickExistingIds: [],
                                      })
                                    }
                                  >
                                    {slot.name}
                                  </SelectionPill>
                                ))}
                              </div>
                            ) : null}
                            {ed.selectedClass && ed.selectedSubjectId ? (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className={cn(
                                    SA_BTN_OUTLINE,
                                    ed.assignSource === 'studio' && 'border-emerald-500 bg-emerald-50',
                                  )}
                                  onClick={() =>
                                    patchEditor(period.id, {
                                      assignSource: ed.assignSource === 'studio' ? null : 'studio',
                                      pickExistingIds: [],
                                    })
                                  }
                                >
                                  Content Studio
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className={cn(
                                    SA_BTN_OUTLINE,
                                    ed.assignSource === 'ott' && 'border-violet-400 bg-violet-50',
                                  )}
                                  onClick={() =>
                                    patchEditor(period.id, {
                                      assignSource: ed.assignSource === 'ott' ? null : 'ott',
                                      pickExistingIds: [],
                                    })
                                  }
                                >
                                  Viswam OTT
                                </Button>
                              </div>
                            ) : null}
                            {ed.assignSource ? (
                              <div className="space-y-2 rounded-lg border p-3">
                                <Input
                                  className={SA_INPUT}
                                  placeholder="Search…"
                                  value={ed.searchQ}
                                  onChange={(e) =>
                                    patchEditor(period.id, { searchQ: e.target.value })
                                  }
                                />
                                <div className="max-h-48 overflow-y-auto border rounded-lg p-2">
                                  {existingOptions.map((o) => (
                                    <label key={o.id} className="flex gap-2 p-2 text-sm">
                                      <input
                                        type="checkbox"
                                        checked={ed.pickExistingIds.includes(o.id)}
                                        onChange={() => {
                                          const ids = ed.pickExistingIds.includes(o.id)
                                            ? ed.pickExistingIds.filter((x) => x !== o.id)
                                            : [...ed.pickExistingIds, o.id];
                                          patchEditor(period.id, { pickExistingIds: ids });
                                        }}
                                      />
                                      {o.title}
                                    </label>
                                  ))}
                                </div>
                                <Button
                                  className={SA_BTN_ACCENT}
                                  disabled={!ed.pickExistingIds.length || savingPick}
                                  onClick={() => void handleSavePickedExistingFlat(period)}
                                >
                                  Add selected to period
                                </Button>
                              </div>
                            ) : null}
                          </>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <p className="px-5 pb-3 text-xs text-slate-500">
                    Click the row to open and {useSubtopics ? 'add subtopics with videos' : 'add content'}.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
