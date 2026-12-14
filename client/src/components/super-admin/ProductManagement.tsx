import { loadErrorMessage } from "@/lib/http-error";
import { LoadError } from "@/components/LoadError";
import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Package, Plus, Loader2, Trash2, X, Save, Layers, GraduationCap, Pencil } from "lucide-react";
import {
  fetchProducts,
  deleteProduct,
  updateProduct,
  uploadProductPoster,
  invalidateAdminProductWorkspaceCache,
  type Product,
  type ProductStructureType,
  type SubjectsByClass,
  isLevelBasedProduct,
  normalizeClassNumber,
  getProductClassNumbers,
  getProductLevelNumbers,
} from "@/lib/products";
import {
  CURRICULUM_PRODUCT_GROUP_OPTIONS,
  OPEN_ACCESS_PRODUCT_GROUPS,
  PRODUCT_POSTER_SIZE_HINT,
  isOpenAccessProduct,
  normalizeProductGroup,
  type OpenAccessProductGroup,
} from "@/lib/product-groups";
import { ACADEMIC_STREAM_OPTIONS } from "@/lib/academic-streams";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { API_BASE_URL } from "@/lib/api-config";
import { resolveProductPosterUrl } from "@/lib/media-url";
import { SuperAdminPageHeader } from "@/components/super-admin/premium";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AbacusCatalogSettings } from "@/components/super-admin/AbacusCatalogSettings";

export type ProductCatalogEdit = {
  structureType: ProductStructureType;
  catalogClassNumbers: string[];
  sameSubjectsForAllClasses: boolean;
  catalogSubjects: string[];
  subjectsByClass: SubjectsByClass;
  catalogCategories: string[];
};

export type ProductMetaEdit = {
  name: string;
  description: string;
  productGroup: string;
  periodUseSubtopics: boolean;
  posterUrl: string;
};

function productToMetaEdit(p: Product): ProductMetaEdit {
  return {
    name: p.name || "",
    description: p.description || "",
    productGroup: normalizeProductGroup(p.productGroup) || "",
    periodUseSubtopics: !!p.periodUseSubtopics,
    posterUrl: p.posterUrl || "",
  };
}

function productToEdit(p: Product): ProductCatalogEdit {
  const slotNumbers = isLevelBasedProduct(p)
    ? getProductLevelNumbers(p)
    : getProductClassNumbers(p);
  return {
    structureType: p.structureType || "class_based",
    catalogClassNumbers: slotNumbers,
    sameSubjectsForAllClasses: p.sameSubjectsForAllClasses !== false,
    catalogSubjects: [...(p.catalogSubjects || [])],
    subjectsByClass: { ...(p.subjectsByClass || {}) },
    catalogCategories: [...(p.catalogCategories || [])],
  };
}

function validateClassBased(edit: ProductCatalogEdit): string | null {
  if (edit.structureType !== "class_based") return null;
  if (!edit.catalogClassNumbers.length) {
    return "Add at least one class for this product.";
  }
  return null;
}

function validateLevelBased(edit: ProductCatalogEdit): string | null {
  if (edit.structureType !== "level_based") return null;
  if (!edit.catalogClassNumbers.length) {
    return "Add at least one level for this product.";
  }
  return null;
}

function validateCatalog(edit: ProductCatalogEdit): string | null {
  return validateClassBased(edit) || validateLevelBased(edit);
}

function buildSavePayload(edit: ProductCatalogEdit) {
  if (edit.structureType === "level_based") {
    return {
      structureType: edit.structureType,
      catalogClassNumbers: edit.catalogClassNumbers,
      catalogCategories: edit.catalogCategories,
    };
  }
  return {
    structureType: edit.structureType,
    catalogClassNumbers: edit.catalogClassNumbers,
    sameSubjectsForAllClasses: edit.sameSubjectsForAllClasses,
    catalogSubjects: edit.sameSubjectsForAllClasses ? edit.catalogSubjects : [],
    subjectsByClass: edit.sameSubjectsForAllClasses ? {} : edit.subjectsByClass,
  };
}

function TagChips({
  tags,
  emptyHint,
  onRemove,
}: {
  tags: string[];
  emptyHint: string;
  onRemove?: (name: string) => void;
}) {
  if (!tags.length) {
    return <p className="text-xs text-slate-400">{emptyHint}</p>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((s) => (
        <Badge
          key={s}
          variant="secondary"
          className="gap-1 pr-1 bg-[var(--brand-emerald)]/10 text-[var(--brand-navy)] border border-[var(--brand-emerald)]/25"
        >
          {s}
          {onRemove && (
            <button
              type="button"
              className="rounded-full hover:bg-red-100 p-0.5"
              onClick={() => onRemove(s)}
              aria-label={`Remove ${s}`}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </Badge>
      ))}
    </div>
  );
}

function TagInputRow({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (name: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft("");
  };
  return (
    <div className="flex gap-2 max-w-md">
      <Input
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), submit())}
        className="h-9"
      />
      <Button type="button" variant="outline" size="sm" onClick={submit}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

function SlotNumbersEditor({
  numbers,
  onChange,
  variant,
}: {
  numbers: string[];
  onChange: (next: string[]) => void;
  variant: "class" | "level";
}) {
  const label = variant === "level" ? "Level" : "Class";
  const Icon = variant === "level" ? Layers : GraduationCap;
  const add = (raw: string) => {
    const cn = normalizeClassNumber(raw);
    if (!cn || numbers.includes(cn)) return;
    onChange([...numbers, cn].sort((a, b) => Number(a) - Number(b)));
  };
  return (
    <div className="space-y-2">
      <Label className="text-[var(--brand-navy)] flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-[var(--brand-emerald-strong)]" />
        {label}s <span className="text-red-600">*</span>
      </Label>
      <TagChips
        tags={numbers.map((n) => `${label} ${n}`)}
        emptyHint={`Required — add ${label.toLowerCase()} numbers (e.g. 1, 2, 10) and press Enter.`}
        onRemove={(chip) => {
          const n = chip.replace(new RegExp(`^${label}\\s+`, "i"), "");
          onChange(numbers.filter((c) => c !== n));
        }}
      />
      <TagInputRow placeholder={`${label} number, press Enter`} onAdd={add} />
    </div>
  );
}

function SubjectTagsEditor({
  subjects,
  onChange,
  title,
}: {
  subjects: string[];
  onChange: (next: string[]) => void;
  title?: string;
}) {
  const add = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || subjects.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;
    onChange([...subjects, trimmed]);
  };
  const addAllCombinations = () => {
    const existing = new Set(subjects.map((s) => s.toLowerCase()));
    const next = [...subjects];
    for (const stream of ACADEMIC_STREAM_OPTIONS) {
      if (!existing.has(stream.toLowerCase())) next.push(stream);
    }
    onChange(next);
  };
  return (
    <div className="space-y-2">
      {title ? <p className="text-xs font-medium text-[var(--brand-navy)]">{title}</p> : null}
      <TagChips
        tags={subjects}
        emptyHint="No subjects yet."
        onRemove={(n) => onChange(subjects.filter((s) => s !== n))}
      />
      <div className="flex flex-wrap gap-1.5">
        {ACADEMIC_STREAM_OPTIONS.map((stream) => {
          const selected = subjects.some((s) => s.toLowerCase() === stream.toLowerCase());
          return (
            <Button
              key={stream}
              type="button"
              size="sm"
              variant={selected ? "default" : "outline"}
              className="h-7 rounded-full px-2.5 text-[11px]"
              disabled={selected}
              onClick={() => add(stream)}
            >
              {stream}
            </Button>
          );
        })}
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 rounded-full px-2.5 text-[11px]"
          onClick={addAllCombinations}
        >
          Add all combinations
        </Button>
      </div>
      <TagInputRow placeholder="Subject name, press Enter" onAdd={add} />
    </div>
  );
}

function ClassBasedCatalogBlock({
  edit,
  onChange,
  showSave,
  onSave,
  saving,
}: {
  edit: ProductCatalogEdit;
  onChange: (next: ProductCatalogEdit) => void;
  showSave?: boolean;
  onSave?: () => void;
  saving?: boolean;
}) {
  const setClasses = (catalogClassNumbers: string[]) => {
    const subjectsByClass = { ...edit.subjectsByClass };
    catalogClassNumbers.forEach((cn) => {
      if (!subjectsByClass[cn]) subjectsByClass[cn] = [];
    });
    Object.keys(subjectsByClass).forEach((cn) => {
      if (!catalogClassNumbers.includes(cn)) delete subjectsByClass[cn];
    });
    onChange({ ...edit, catalogClassNumbers, subjectsByClass });
  };

  return (
    <div className="rounded-xl border border-[var(--brand-emerald)]/20 bg-emerald-50/40 p-4 space-y-4">
      <SlotNumbersEditor
        numbers={edit.catalogClassNumbers}
        onChange={setClasses}
        variant="class"
      />

      <div className="flex items-center gap-2 pt-1">
        <Checkbox
          id="same-subjects-all"
          checked={edit.sameSubjectsForAllClasses}
          onCheckedChange={(checked) =>
            onChange({
              ...edit,
              sameSubjectsForAllClasses: checked === true,
            })
          }
        />
        <Label htmlFor="same-subjects-all" className="font-normal cursor-pointer text-sm">
          Same subjects for all classes
        </Label>
      </div>

      {edit.sameSubjectsForAllClasses ? (
        <div className="space-y-2 pl-0">
          <Label className="text-[var(--brand-navy)]">
            Subjects <span className="text-slate-500 font-normal">(optional)</span>
          </Label>
          <SubjectTagsEditor
            subjects={edit.catalogSubjects}
            onChange={(catalogSubjects) => onChange({ ...edit, catalogSubjects })}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Add subjects separately for each class. Add classes above first.
          </p>
          {edit.catalogClassNumbers.length === 0 ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-2">
              Add at least one class to set subjects per class.
            </p>
          ) : (
            edit.catalogClassNumbers.map((cn) => (
              <div
                key={cn}
                className="rounded-lg border border-white/80 bg-white/70 p-3 space-y-2"
              >
                <SubjectTagsEditor
                  title={`Class ${cn}`}
                  subjects={edit.subjectsByClass[cn] || []}
                  onChange={(list) =>
                    onChange({
                      ...edit,
                      subjectsByClass: { ...edit.subjectsByClass, [cn]: list },
                    })
                  }
                />
              </div>
            ))
          )}
        </div>
      )}

      {showSave && onSave ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full border-[var(--brand-emerald)]/40 text-[var(--brand-emerald-strong)]"
          onClick={onSave}
          disabled={saving || edit.catalogClassNumbers.length === 0}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
          Save catalog setup
        </Button>
      ) : null}
    </div>
  );
}

function LevelBasedCatalogBlock({
  edit,
  onChange,
  showSave,
  onSave,
  saving,
}: {
  edit: ProductCatalogEdit;
  onChange: (next: ProductCatalogEdit) => void;
  showSave?: boolean;
  onSave?: () => void;
  saving?: boolean;
}) {
  const addCategory = (name: string) => {
    const trimmed = name.trim();
    if (
      !trimmed ||
      edit.catalogCategories.some((s) => s.toLowerCase() === trimmed.toLowerCase())
    ) {
      return;
    }
    onChange({ ...edit, catalogCategories: [...edit.catalogCategories, trimmed] });
  };
  return (
    <div className="rounded-xl border border-[var(--brand-emerald)]/20 bg-emerald-50/40 p-4 space-y-4">
      <SlotNumbersEditor
        numbers={edit.catalogClassNumbers}
        onChange={(catalogClassNumbers) => onChange({ ...edit, catalogClassNumbers })}
        variant="level"
      />
      <div className="space-y-2 pt-1 border-t border-[var(--brand-emerald)]/15">
        <Label className="text-[var(--brand-navy)] flex items-center gap-1">
          <Layers className="h-3.5 w-3.5 text-[var(--brand-emerald-strong)]" />
          Categories <span className="text-slate-500 font-normal">(optional)</span>
        </Label>
        <p className="text-xs text-slate-600">
          Category names apply across all levels (e.g. Beginner, Intermediate). Content studio uses
          each level as a separate slot.
        </p>
        <TagChips
          tags={edit.catalogCategories}
          emptyHint="No categories yet."
          onRemove={(n) =>
            onChange({
              ...edit,
              catalogCategories: edit.catalogCategories.filter((s) => s !== n),
            })
          }
        />
        <TagInputRow placeholder="Category name, press Enter" onAdd={addCategory} />
      </div>
      {showSave && onSave ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full border-[var(--brand-emerald)]/40 text-[var(--brand-emerald-strong)]"
          onClick={onSave}
          disabled={saving || edit.catalogClassNumbers.length === 0}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
          Save catalog setup
        </Button>
      ) : null}
    </div>
  );
}

const emptyForm = (): ProductCatalogEdit => ({
  structureType: "class_based",
  catalogClassNumbers: [],
  sameSubjectsForAllClasses: true,
  catalogSubjects: [],
  subjectsByClass: {},
  catalogCategories: [],
});

export default function ProductManagement({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [savingCatalogCode, setSavingCatalogCode] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [editCatalog, setEditCatalog] = useState<Record<string, ProductCatalogEdit>>({});
  const [editMeta, setEditMeta] = useState<Record<string, ProductMetaEdit>>({});
  const [form, setForm] = useState<ProductCatalogEdit>(emptyForm());
  const [formMeta, setFormMeta] = useState({
    code: "",
    name: "",
    description: "",
    productGroup: "",
    posterUrl: "",
  });
  const [uploadingCreatePoster, setUploadingCreatePoster] = useState(false);
  const [uploadingEditPosterCode, setUploadingEditPosterCode] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [openAccessCreateGroup, setOpenAccessCreateGroup] = useState<OpenAccessProductGroup | null>(
    null,
  );
  const [openAccessForm, setOpenAccessForm] = useState({ code: "", name: "", posterUrl: "" });
  const [creatingOpenAccess, setCreatingOpenAccess] = useState(false);
  const [uploadingOpenAccessPoster, setUploadingOpenAccessPoster] = useState(false);

  const productsByGroup = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      if (isOpenAccessProduct(p)) continue;
      const group = normalizeProductGroup(p.productGroup) || "Other";
      if (!map.has(group)) map.set(group, []);
      map.get(group)!.push(p);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const openAccessByGroup = useMemo(
    () =>
      OPEN_ACCESS_PRODUCT_GROUPS.map((group) => ({
        group,
        products: products.filter((p) => normalizeProductGroup(p.productGroup) === group),
      })),
    [products],
  );

  const resetCreateForm = () => {
    setFormMeta({ code: "", name: "", description: "", productGroup: "", posterUrl: "" });
    setForm(emptyForm());
    setShowCreate(false);
  };

  const syncProductEdits = (list: Product[]) => {
    const catalogMap: Record<string, ProductCatalogEdit> = {};
    const metaMap: Record<string, ProductMetaEdit> = {};
    list.forEach((p) => {
      catalogMap[p.code] = productToEdit(p);
      metaMap[p.code] = productToMetaEdit(p);
    });
    setEditCatalog(catalogMap);
    setEditMeta(metaMap);
  };

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await fetchProducts({ strict: true });
      setProducts(list);
      syncProductEdits(list);
    } catch (err) {
      setLoadError(loadErrorMessage(err, "products")); // F-7
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    if (!formMeta.code.trim() || !formMeta.name.trim()) return;
    const classErr = validateClassBased(form);
    if (classErr) {
      toast({ title: "Classes required", description: classErr, variant: "destructive" });
      return;
    }
    setCreating(true);
    const token = localStorage.getItem("authToken");
    const res = await fetch(`${API_BASE_URL}/api/super-admin/products`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token || ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: formMeta.code.trim().toUpperCase().replace(/\s+/g, "_"),
        name: formMeta.name.trim(),
        description: formMeta.description.trim(),
        productGroup: formMeta.productGroup.trim() || undefined,
        posterUrl: formMeta.posterUrl.trim() || undefined,
        isPremium: true,
        ...buildSavePayload(form),
      }),
    });
    setCreating(false);
    if (res.ok) {
      invalidateAdminProductWorkspaceCache();
      setFormMeta({ code: "", name: "", description: "", productGroup: "", posterUrl: "" });
      setForm(emptyForm());
      setShowCreate(false);
      toast({ title: "Product created" });
      await load();
    } else {
      const j = await res.json().catch(() => ({}));
      toast({ title: "Failed", description: j.message, variant: "destructive" });
    }
  };

  const resetOpenAccessForm = () => {
    setOpenAccessForm({ code: "", name: "", posterUrl: "" });
    setOpenAccessCreateGroup(null);
  };

  const handleCreateOpenAccess = async (group: OpenAccessProductGroup) => {
    if (!openAccessForm.code.trim() || !openAccessForm.name.trim()) {
      toast({
        title: "Name and code required",
        description: "Enter a product name and product code.",
        variant: "destructive",
      });
      return;
    }
    setCreatingOpenAccess(true);
    const token = localStorage.getItem("authToken");
    const res = await fetch(`${API_BASE_URL}/api/super-admin/products`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token || ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        code: openAccessForm.code.trim().toUpperCase().replace(/\s+/g, "_"),
        name: openAccessForm.name.trim(),
        productGroup: group,
        posterUrl: openAccessForm.posterUrl.trim() || undefined,
        openAccess: true,
        isPremium: true,
        structureType: "class_based",
        catalogClassNumbers: [],
      }),
    });
    setCreatingOpenAccess(false);
    if (res.ok) {
      invalidateAdminProductWorkspaceCache();
      resetOpenAccessForm();
      toast({ title: "Product created", description: `Added to ${group}.` });
      await load();
    } else {
      const j = await res.json().catch(() => ({}));
      toast({ title: "Failed", description: j.message, variant: "destructive" });
    }
  };

  const startEdit = (p: Product) => {
    setEditingCode(p.code);
    setEditCatalog((m) => ({ ...m, [p.code]: productToEdit(p) }));
    setEditMeta((m) => ({ ...m, [p.code]: productToMetaEdit(p) }));
  };

  const cancelEdit = (p: Product) => {
    setEditingCode((code) => (code === p.code ? null : code));
    setEditCatalog((m) => ({ ...m, [p.code]: productToEdit(p) }));
    setEditMeta((m) => ({ ...m, [p.code]: productToMetaEdit(p) }));
  };

  const saveProduct = async (p: Product) => {
    const edit = editCatalog[p.code];
    const meta = editMeta[p.code];
    if (!edit || !meta) return;
    if (!meta.name.trim()) {
      toast({ title: "Name required", description: "Product name cannot be empty.", variant: "destructive" });
      return;
    }
    const openAccess = isOpenAccessProduct(p) || isOpenAccessProduct(meta);
    if (!openAccess) {
      const catalogErr = validateCatalog(edit);
      if (catalogErr) {
        toast({ title: "Catalog required", description: catalogErr, variant: "destructive" });
        return;
      }
    }
    setSavingCatalogCode(p.code);
    const result = await updateProduct(p.code, {
      name: meta.name.trim(),
      description: meta.description.trim(),
      productGroup: meta.productGroup.trim() || "",
      posterUrl: meta.posterUrl.trim() || "",
      ...(openAccess
        ? { openAccess: true }
        : { periodUseSubtopics: meta.periodUseSubtopics, ...buildSavePayload(edit) }),
    });
    setSavingCatalogCode(null);
    if (result.ok) {
      invalidateAdminProductWorkspaceCache();
      setEditingCode((code) => (code === p.code ? null : code));
      toast({
        title: "Product updated",
        description: `${meta.name.trim()} — details and catalog synced everywhere.`,
      });
      await load();
    } else {
      toast({ title: "Failed", description: result.message, variant: "destructive" });
    }
  };

  const handleDelete = async (p: Product) => {
    setDeletingCode(p.code);
    const result = await deleteProduct(p.code);
    setDeletingCode(null);
    if (result.ok) {
      toast({ title: "Deleted", description: `"${p.name}" was removed from the catalog.` });
      await load();
    } else {
      toast({
        title: "Cannot delete",
        description: result.message || "Failed to delete product",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="sa-premium-scope space-y-6">
      {!embedded ? (
        <SuperAdminPageHeader
          title="Product catalog"
          description="Class-based products need class numbers; level-based products need level numbers. Vocational Courses and Edutalks are added separately and appear on Admin, Teacher, and Student dashboards without assignment."
          icon={Package}
        />
      ) : null}

      {embedded && !showCreate ? (
        <Button
          type="button"
          className="w-full rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)] sm:w-fit"
          onClick={() => setShowCreate(true)}
        >
          <Plus className="mr-2 h-4 w-4" />
          Add product
        </Button>
      ) : null}

      {(!embedded || showCreate) ? (
      <Card className="rounded-2xl border-2 border-[var(--brand-navy)]/10">
        <CardHeader>
          <CardTitle className="text-lg text-[var(--brand-navy)]">
            {embedded ? "New product" : "Add product"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Code</Label>
              <Input
                placeholder="e.g. ABACUS"
                value={formMeta.code}
                onChange={(e) => setFormMeta({ ...formMeta, code: e.target.value })}
              />
            </div>
            <div>
              <Label>Name</Label>
              <Input
                placeholder="Display name"
                value={formMeta.name}
                onChange={(e) => setFormMeta({ ...formMeta, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Product group</Label>
              <Select
                value={formMeta.productGroup || undefined}
                onValueChange={(productGroup) => setFormMeta({ ...formMeta, productGroup })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="e.g. Risers, Winners" />
                </SelectTrigger>
                <SelectContent>
                  {CURRICULUM_PRODUCT_GROUP_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Description</Label>
              <Input
                placeholder="Optional"
                value={formMeta.description}
                onChange={(e) => setFormMeta({ ...formMeta, description: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-product-poster">Product poster</Label>
            <Input
              id="create-product-poster"
              type="file"
              accept="image/*"
              className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
              disabled={uploadingCreatePoster}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setUploadingCreatePoster(true);
                const result = await uploadProductPoster(file);
                setUploadingCreatePoster(false);
                e.target.value = "";
                if (result.ok && result.posterUrl) {
                  setFormMeta((m) => ({ ...m, posterUrl: result.posterUrl! }));
                } else {
                  toast({
                    title: "Poster upload failed",
                    description: result.message,
                    variant: "destructive",
                  });
                }
              }}
            />
            {uploadingCreatePoster ? (
              <p className="text-xs text-slate-500">Uploading poster…</p>
            ) : null}
            {formMeta.posterUrl ? (
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                <img
                  src={resolveProductPosterUrl(formMeta.posterUrl, formMeta.posterUrl)}
                  alt="Product poster preview"
                  className="h-16 w-16 rounded-md object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-700">Poster ready</p>
                  <p className="truncate text-xs text-slate-500">{formMeta.posterUrl}</p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  onClick={() => setFormMeta((m) => ({ ...m, posterUrl: "" }))}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <p className="text-xs text-slate-500">{PRODUCT_POSTER_SIZE_HINT}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-[var(--brand-navy)]">Product structure</Label>
            <RadioGroup
              value={form.structureType}
              onValueChange={(v) =>
                setForm((f) => ({ ...f, structureType: v as ProductStructureType }))
              }
              className="flex flex-wrap gap-4"
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="class_based" id="structure-class" />
                <Label htmlFor="structure-class" className="font-normal cursor-pointer">
                  Class based
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="level_based" id="structure-level" />
                <Label htmlFor="structure-level" className="font-normal cursor-pointer">
                  Level based
                </Label>
              </div>
            </RadioGroup>
          </div>

          {form.structureType === "level_based" ? (
            <LevelBasedCatalogBlock edit={form} onChange={setForm} />
          ) : (
            <ClassBasedCatalogBlock edit={form} onChange={setForm} />
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="w-fit rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]"
              onClick={handleCreate}
              disabled={creating || form.catalogClassNumbers.length === 0}
            >
              {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Create product
            </Button>
            {embedded ? (
              <Button
                type="button"
                variant="outline"
                className="w-fit rounded-xl"
                onClick={resetCreateForm}
                disabled={creating}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
      ) : null}

      {openAccessByGroup.map(({ group, products: groupProducts }) => {
        const isCreating = openAccessCreateGroup === group;
        return (
          <section key={group} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[var(--brand-navy)]">{group}</h2>
                <Badge variant="secondary" className="rounded-full text-[10px]">
                  {groupProducts.length}
                </Badge>
              </div>
              {!isCreating ? (
                <Button
                  type="button"
                  className="rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]"
                  onClick={() => {
                    setOpenAccessForm({ code: "", name: "", posterUrl: "" });
                    setOpenAccessCreateGroup(group);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Add Product
                </Button>
              ) : null}
            </div>
            <p className="text-sm text-slate-600">
              Visible automatically to Admin, Teacher, and Student dashboards on mobile and desktop.
              No school or user assignment required.
            </p>

            {isCreating ? (
              <Card className="rounded-2xl border-2 border-[var(--brand-navy)]/10">
                <CardHeader>
                  <CardTitle className="text-lg text-[var(--brand-navy)]">
                    New {group} product
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label>Product Name</Label>
                      <Input
                        placeholder="Display name"
                        value={openAccessForm.name}
                        onChange={(e) =>
                          setOpenAccessForm((m) => ({ ...m, name: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label>Product Code</Label>
                      <Input
                        placeholder="e.g. VOC_WELDING"
                        value={openAccessForm.code}
                        onChange={(e) =>
                          setOpenAccessForm((m) => ({ ...m, code: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`open-access-poster-${group}`}>Upload Image</Label>
                    <Input
                      id={`open-access-poster-${group}`}
                      type="file"
                      accept="image/*"
                      className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
                      disabled={uploadingOpenAccessPoster}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploadingOpenAccessPoster(true);
                        const result = await uploadProductPoster(file);
                        setUploadingOpenAccessPoster(false);
                        e.target.value = "";
                        if (result.ok && result.posterUrl) {
                          setOpenAccessForm((m) => ({ ...m, posterUrl: result.posterUrl! }));
                        } else {
                          toast({
                            title: "Image upload failed",
                            description: result.message,
                            variant: "destructive",
                          });
                        }
                      }}
                    />
                    <p className="text-xs text-slate-500">{PRODUCT_POSTER_SIZE_HINT}</p>
                    {uploadingOpenAccessPoster ? (
                      <p className="text-xs text-slate-500">Uploading image…</p>
                    ) : null}
                    {openAccessForm.posterUrl ? (
                      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <img
                          src={resolveProductPosterUrl(
                            openAccessForm.posterUrl,
                            openAccessForm.posterUrl,
                          )}
                          alt="Product image preview"
                          className="h-16 w-16 rounded-md object-cover"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={() => setOpenAccessForm((m) => ({ ...m, posterUrl: "" }))}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="w-fit rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]"
                      onClick={() => void handleCreateOpenAccess(group)}
                      disabled={
                        creatingOpenAccess ||
                        !openAccessForm.code.trim() ||
                        !openAccessForm.name.trim()
                      }
                    >
                      {creatingOpenAccess ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Plus className="mr-2 h-4 w-4" />
                      )}
                      Create product
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-fit rounded-xl"
                      onClick={resetOpenAccessForm}
                      disabled={creatingOpenAccess}
                    >
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {groupProducts.length === 0 && !isCreating ? (
              <p className="text-sm text-slate-400">No {group} products yet.</p>
            ) : (
              <div className={cn("grid gap-4", embedded ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-3")}>
                {groupProducts.map((p) => {
                  const meta = editMeta[p.code] || productToMetaEdit(p);
                  const isEditing = editingCode === p.code;
                  return (
                    <Card key={p.code} className="rounded-2xl border-2 border-[var(--brand-navy)]/10">
                      <CardHeader className="pb-2">
                        {!isEditing && (meta.posterUrl || p.posterUrl) ? (
                          <img
                            src={resolveProductPosterUrl(
                              meta.posterUrl || p.posterUrl,
                              meta.posterUrl || p.posterUrl,
                            )}
                            alt={`${p.name} image`}
                            className="mb-3 h-28 w-full rounded-xl object-cover"
                          />
                        ) : null}
                        <div className="mb-2 flex items-start justify-between gap-2">
                          {isEditing ? (
                            <div className="min-w-0 flex-1 space-y-3">
                              <div>
                                <Label>Product Name</Label>
                                <Input
                                  value={meta.name}
                                  onChange={(e) =>
                                    setEditMeta((m) => ({
                                      ...m,
                                      [p.code]: { ...meta, name: e.target.value },
                                    }))
                                  }
                                />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor={`open-poster-${p.code}`}>Upload Image</Label>
                                <Input
                                  id={`open-poster-${p.code}`}
                                  type="file"
                                  accept="image/*"
                                  className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
                                  disabled={uploadingEditPosterCode === p.code}
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    setUploadingEditPosterCode(p.code);
                                    const result = await uploadProductPoster(file);
                                    setUploadingEditPosterCode(null);
                                    e.target.value = "";
                                    if (result.ok && result.posterUrl) {
                                      setEditMeta((m) => ({
                                        ...m,
                                        [p.code]: { ...meta, posterUrl: result.posterUrl! },
                                      }));
                                    } else {
                                      toast({
                                        title: "Image upload failed",
                                        description: result.message,
                                        variant: "destructive",
                                      });
                                    }
                                  }}
                                />
                                <p className="text-xs text-slate-500">{PRODUCT_POSTER_SIZE_HINT}</p>
                                {meta.posterUrl ? (
                                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                                    <img
                                      src={resolveProductPosterUrl(meta.posterUrl, meta.posterUrl)}
                                      alt="Preview"
                                      className="h-14 w-14 rounded-md object-cover"
                                    />
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        setEditMeta((m) => ({
                                          ...m,
                                          [p.code]: { ...meta, posterUrl: "" },
                                        }))
                                      }
                                    >
                                      Remove image
                                    </Button>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <div className="min-w-0 flex-1 space-y-1">
                              <CardTitle className="text-base leading-snug text-[var(--brand-navy)] line-clamp-2">
                                {p.name}
                              </CardTitle>
                              <p className="text-xs font-mono text-slate-500">{p.code}</p>
                            </div>
                          )}
                          {!isEditing ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8 border-slate-200 text-[var(--brand-navy)] hover:bg-slate-50"
                                onClick={() => startEdit(p)}
                                aria-label={`Edit ${p.name}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8 border-slate-200 hover:bg-red-50 hover:border-red-200"
                                    disabled={deletingCode === p.code}
                                    aria-label={`Delete ${p.name}`}
                                  >
                                    {deletingCode === p.code ? (
                                      <Loader2 className="h-4 w-4 animate-spin text-red-600" />
                                    ) : (
                                      <Trash2 className="h-4 w-4 text-red-600" />
                                    )}
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Delete product?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Remove <strong>{p.name}</strong> ({p.code}) from {group}.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-red-600 hover:bg-red-700"
                                      onClick={() => handleDelete(p)}
                                    >
                                      Delete
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          ) : null}
                        </div>
                      </CardHeader>
                      {isEditing ? (
                        <CardContent>
                          <p className="mb-3 text-xs font-mono text-slate-500">{p.code}</p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              className="rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]"
                              onClick={() => saveProduct(p)}
                              disabled={savingCatalogCode === p.code || !meta.name.trim()}
                            >
                              {savingCatalogCode === p.code ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                              ) : (
                                <Save className="h-4 w-4 mr-2" />
                              )}
                              Save changes
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => cancelEdit(p)}
                              disabled={savingCatalogCode === p.code}
                            >
                              Cancel
                            </Button>
                          </div>
                        </CardContent>
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {embedded ? (
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            Licensed catalog ({productsByGroup.reduce((n, [, list]) => n + list.length, 0)})
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Assign a <strong>Product group</strong> (Risers, Winners, …). For subjects, use stream
            combinations M · MP · MBIC · MBIPC · MPC · MBC or type custom names.
          </p>
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--brand-emerald-strong)]" />
        </div>
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => void load()} />
      ) : (
        <div className="space-y-8">
          {productsByGroup.map(([group, groupProducts]) => (
            <section key={group} className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">{group}</h3>
                <Badge variant="secondary" className="rounded-full text-[10px]">
                  {groupProducts.length}
                </Badge>
              </div>
              <div className={cn("grid gap-4", embedded ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-3")}>
                {groupProducts.map((p) => {
            const levelBased = isLevelBasedProduct(p);
            const edit = editCatalog[p.code] || productToEdit(p);
            const meta = editMeta[p.code] || productToMetaEdit(p);
            const isEditing = editingCode === p.code;
            const slotCount = edit.catalogClassNumbers.length;
            return (
              <Card
                key={p.code}
                className={cn(
                  "rounded-2xl border-2",
                  isEditing ||
                    slotCount > 0 ||
                    edit.catalogSubjects.length > 0 ||
                    edit.catalogCategories.length > 0
                    ? "border-[var(--brand-emerald)]/20"
                    : "border-slate-200",
                )}
              >
                <CardHeader className="pb-2">
                  {!isEditing && (meta.posterUrl || p.posterUrl) ? (
                    <img
                      src={resolveProductPosterUrl(meta.posterUrl || p.posterUrl, meta.posterUrl || p.posterUrl)}
                      alt={`${p.name} poster`}
                      className="mb-3 h-28 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  <div className="mb-2 flex items-start justify-between gap-2">
                    {isEditing ? (
                      <div className="min-w-0 flex-1 space-y-3">
                        <div>
                          <Label>Name</Label>
                          <Input
                            value={meta.name}
                            onChange={(e) =>
                              setEditMeta((m) => ({
                                ...m,
                                [p.code]: { ...meta, name: e.target.value },
                              }))
                            }
                          />
                        </div>
                        <div>
                          <Label>Product group</Label>
                          <Select
                            value={meta.productGroup || undefined}
                            onValueChange={(productGroup) =>
                              setEditMeta((m) => ({
                                ...m,
                                [p.code]: { ...meta, productGroup },
                              }))
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="e.g. Risers, Winners" />
                            </SelectTrigger>
                            <SelectContent>
                              {CURRICULUM_PRODUCT_GROUP_OPTIONS.map((g) => (
                                <SelectItem key={g} value={g}>
                                  {g}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label>Description</Label>
                          <Input
                            value={meta.description}
                            onChange={(e) =>
                              setEditMeta((m) => ({
                                ...m,
                                [p.code]: { ...meta, description: e.target.value },
                              }))
                            }
                            placeholder="Optional"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor={`poster-${p.code}`}>Product poster</Label>
                          <Input
                            id={`poster-${p.code}`}
                            type="file"
                            accept="image/*"
                            className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
                            disabled={uploadingEditPosterCode === p.code}
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              setUploadingEditPosterCode(p.code);
                              const result = await uploadProductPoster(file);
                              setUploadingEditPosterCode(null);
                              e.target.value = "";
                              if (result.ok && result.posterUrl) {
                                setEditMeta((m) => ({
                                  ...m,
                                  [p.code]: { ...meta, posterUrl: result.posterUrl! },
                                }));
                              } else {
                                toast({
                                  title: "Poster upload failed",
                                  description: result.message,
                                  variant: "destructive",
                                });
                              }
                            }}
                          />
                          {uploadingEditPosterCode === p.code ? (
                            <p className="text-xs text-slate-500">Uploading poster…</p>
                          ) : null}
                          {meta.posterUrl ? (
                            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                              <img
                                src={resolveProductPosterUrl(meta.posterUrl, meta.posterUrl)}
                                alt="Poster preview"
                                className="h-14 w-14 rounded-md object-cover"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setEditMeta((m) => ({
                                    ...m,
                                    [p.code]: { ...meta, posterUrl: "" },
                                  }))
                                }
                              >
                                Remove poster
                              </Button>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500">{PRODUCT_POSTER_SIZE_HINT}</p>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-3">
                          <div>
                            <Label htmlFor={`period-subtopics-${p.code}`}>Period subtopics</Label>
                            <p className="text-xs text-slate-500 mt-1">
                              On: Period → Subtopic → Videos. Off: Period → Videos (classic layout).
                            </p>
                          </div>
                          <Switch
                            id={`period-subtopics-${p.code}`}
                            checked={meta.periodUseSubtopics}
                            onCheckedChange={(periodUseSubtopics) =>
                              setEditMeta((m) => ({
                                ...m,
                                [p.code]: { ...meta, periodUseSubtopics },
                              }))
                            }
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0 flex-1 space-y-1">
                        <CardTitle className="text-base leading-snug text-[var(--brand-navy)] line-clamp-2">
                          {p.name}
                        </CardTitle>
                        {normalizeProductGroup(p.productGroup) ? (
                          <Badge variant="outline" className="rounded-full text-[10px]">
                            {normalizeProductGroup(p.productGroup)}
                          </Badge>
                        ) : null}
                      </div>
                    )}
                    {!isEditing ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 border-slate-200 text-[var(--brand-navy)] hover:bg-slate-50"
                          onClick={() => startEdit(p)}
                          aria-label={`Edit ${p.name}`}
                          title="Edit product"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 border-slate-200 hover:bg-red-50 hover:border-red-200"
                              disabled={deletingCode === p.code}
                              aria-label={`Delete ${p.name}`}
                              title="Delete product"
                            >
                              {deletingCode === p.code ? (
                                <Loader2 className="h-4 w-4 animate-spin text-red-600" />
                              ) : (
                                <Trash2 className="h-4 w-4 text-red-600" />
                              )}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete product?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Remove <strong>{p.name}</strong> ({p.code}) from the catalog. Only
                                delete if no schools are licensed on this product.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                className="bg-red-600 hover:bg-red-700"
                                onClick={() => handleDelete(p)}
                              >
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    ) : null}
                  </div>
                  {!isEditing ? (
                    <div className="mb-2 flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-xs">
                        {levelBased ? "Level based" : "Class based"}
                      </Badge>
                      {p.isPremium ? (
                        <Badge className="bg-[var(--brand-emerald)]">Premium</Badge>
                      ) : (
                        <Badge variant="outline">Standard</Badge>
                      )}
                      {p.periodUseSubtopics ? (
                        <Badge variant="outline" className="border-violet-200 text-violet-800">
                          Subtopic periods
                        </Badge>
                      ) : null}
                    </div>
                  ) : null}
                  {!isEditing ? (
                    <>
                      <p className="text-xs font-mono text-slate-500">{p.code}</p>
                      {slotCount > 0 ? (
                        <p className="text-xs text-slate-500 mt-1">
                          {levelBased ? "Levels" : "Classes"}:{" "}
                          {edit.catalogClassNumbers
                            .map((n) => (levelBased ? `Level ${n}` : `Class ${n}`))
                            .join(", ")}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                </CardHeader>
                <CardContent>
                  {!isEditing ? (
                    <>
                      <p className="text-sm text-slate-600 line-clamp-2">{p.description || "—"}</p>
                      {p.code === "ABACUS" ? (
                        <div className="mt-4">
                          <AbacusCatalogSettings />
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-mono text-slate-500 mb-3">{p.code}</p>
                      <div className="space-y-2 mb-3">
                        <Label className="text-[var(--brand-navy)]">Product structure</Label>
                        <p className="text-sm text-slate-600">
                          {levelBased ? "Level based" : "Class based"} (set at creation)
                        </p>
                      </div>
                      {levelBased ? (
                        <LevelBasedCatalogBlock
                          edit={edit}
                          onChange={(next) =>
                            setEditCatalog((m) => ({ ...m, [p.code]: next }))
                          }
                        />
                      ) : (
                        <ClassBasedCatalogBlock
                          edit={edit}
                          onChange={(next) =>
                            setEditCatalog((m) => ({ ...m, [p.code]: next }))
                          }
                        />
                      )}
                      {p.code === "ABACUS" ? (
                        <div className="mt-4">
                          <AbacusCatalogSettings />
                        </div>
                      ) : null}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-xl bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]"
                          onClick={() => saveProduct(p)}
                          disabled={savingCatalogCode === p.code || edit.catalogClassNumbers.length === 0}
                        >
                          {savingCatalogCode === p.code ? (
                            <Loader2 className="h-4 w-4 animate-spin mr-2" />
                          ) : (
                            <Save className="h-4 w-4 mr-2" />
                          )}
                          Save changes
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => cancelEdit(p)}
                          disabled={savingCatalogCode === p.code}
                        >
                          Cancel
                        </Button>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
