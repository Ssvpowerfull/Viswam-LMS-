import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  BANNER_GRADIENT_PRESETS,
  BANNER_ICON_OPTIONS,
  BANNER_IMAGE_SIZE_HINT,
  DESKTOP_BANNER_IMAGE_SIZE_HINT,
  bannerIconToLucide,
  createDashboardBanner,
  deleteDashboardBanner,
  gradientColorsToCss,
  listDashboardBannersAdmin,
  reorderDashboardBanners,
  resolveBannerImageUrl,
  updateDashboardBanner,
  uploadDashboardBannerImage,
  type DashboardBanner,
  type DashboardBannerAudience,
  type DashboardBannerCtaAction,
} from "@/lib/dashboard-banners";

const AUDIENCE_OPTIONS: { id: DashboardBannerAudience; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "admin", label: "School admin" },
  { id: "teacher", label: "Teacher" },
];

const CTA_OPTIONS: { id: DashboardBannerCtaAction; label: string }[] = [
  { id: "open_paths", label: "Open My Programs" },
  { id: "open_product", label: "Open product" },
  { id: "none", label: "No button" },
];

function emptyForm(): Partial<DashboardBanner> {
  return {
    title: "",
    subtitle: "",
    eyebrow: "",
    ctaLabel: "Open My Programs",
    ctaAction: "open_paths",
    productCode: "",
    bannerImageUrl: "",
    desktopBannerImageUrl: "",
    gradientColors: BANNER_GRADIENT_PRESETS[0].colors,
    icon: "school-outline",
    isActive: true,
    audience: "all",
    includeFeaturedPrograms: false,
  };
}

export default function DashboardBannerManagement() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banners, setBanners] = useState<DashboardBanner[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<DashboardBanner>>(emptyForm);
  const formRef = useRef<HTMLDivElement>(null);
  const [uploadingMobileImage, setUploadingMobileImage] = useState(false);
  const [uploadingDesktopImage, setUploadingDesktopImage] = useState(false);

  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setBanners(await listDashboardBannersAdmin(true));
      setLoadError("");
    } catch (err) {
      setLoadError(loadErrorMessage(err, "banners"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The form sits below the whole banner list, so bring it into view or the click looks like it did nothing.
  const showForm = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const startNew = () => {
    setEditingId(null);
    setForm(emptyForm());
    showForm();
  };

  const startEdit = (banner: DashboardBanner) => {
    setEditingId(banner.id);
    setForm({ ...banner });
    showForm();
  };

  const save = async () => {
    if (!String(form.title || "").trim()) {
      toast({ title: "Title is required", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload = {
      title: String(form.title).trim(),
      subtitle: String(form.subtitle || "").trim(),
      eyebrow: String(form.eyebrow || "").trim(),
      ctaLabel: String(form.ctaLabel || "").trim(),
      ctaAction: form.ctaAction || "open_paths",
      productCode: String(form.productCode || "").trim(),
      bannerImageUrl: String(form.bannerImageUrl || "").trim(),
      desktopBannerImageUrl: String(form.desktopBannerImageUrl || "").trim(),
      gradientColors: form.gradientColors || BANNER_GRADIENT_PRESETS[0].colors,
      icon: form.icon || "school-outline",
      isActive: form.isActive !== false,
      audience: form.audience || "all",
      includeFeaturedPrograms: form.includeFeaturedPrograms === true,
    };
    const data = editingId
      ? await updateDashboardBanner(editingId, payload)
      : await createDashboardBanner(payload as DashboardBanner);
    setSaving(false);
    if (!data) {
      toast({ title: "Could not save banner", variant: "destructive" });
      return;
    }
    toast({ title: editingId ? "Banner updated" : "Banner added" });
    setEditingId(data.id);
    setForm({ ...data });
    void load();
  };

  const remove = async (banner: DashboardBanner) => {
    const ok = await deleteDashboardBanner(banner.id);
    if (!ok) {
      toast({ title: "Delete failed", variant: "destructive" });
      return;
    }
    setBanners((prev) => prev.filter((b) => b.id !== banner.id));
    toast({ title: "Banner deleted" });
    if (editingId === banner.id) startNew();
    void load();
  };

  const moveBanner = async (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= banners.length) return;
    const orderedIds = banners.map((b) => b.id);
    const [item] = orderedIds.splice(index, 1);
    orderedIds.splice(nextIndex, 0, item);
    const rows = await reorderDashboardBanners(orderedIds);
    setBanners(rows);
  };

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading banners…</p>;
  }

  const PreviewIcon = bannerIconToLucide(String(form.icon || "school-outline"));
  const previewGradient = gradientColorsToCss(form.gradientColors || BANNER_GRADIENT_PRESETS[0].colors);
  const mobilePreviewSrc = form.bannerImageUrl ? resolveBannerImageUrl(String(form.bannerImageUrl)) : "";
  const desktopPreviewSrc = form.desktopBannerImageUrl
    ? resolveBannerImageUrl(String(form.desktopBannerImageUrl))
    : "";

  const uploadImage = async (
    file: File,
    field: "bannerImageUrl" | "desktopBannerImageUrl",
    setUploading: (value: boolean) => void,
  ) => {
    setUploading(true);
    const result = await uploadDashboardBannerImage(file);
    setUploading(false);
    if (result.ok && result.bannerImageUrl) {
      setForm((f) => ({ ...f, [field]: result.bannerImageUrl }));
      toast({ title: field === "desktopBannerImageUrl" ? "Desktop banner uploaded" : "Mobile banner uploaded" });
      return;
    }
    toast({
      title: "Banner image upload failed",
      description: result.message,
      variant: "destructive",
    });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Home banners</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Every home carousel slide is listed below — welcome plus all program banners. Upload a separate image for Mobile App and Desktop App (sizes are shown on each field).
        </p>
      </div>

      <div className="rounded-2xl border bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-slate-900">Carousel banners</h3>
          <Button type="button" size="sm" variant="outline" onClick={startNew}>
            <Plus className="h-4 w-4 mr-1" />
            Add banner
          </Button>
        </div>
        {loadError ? <LoadError message={loadError} onRetry={() => void load()} /> : null}
        {banners.map((banner, index) => (
          <div key={banner.id} className="flex items-center gap-3 border-t pt-3 first:border-t-0 first:pt-0">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900 truncate">{banner.title}</p>
              <p className="text-xs text-muted-foreground">
                {banner.audience === "all" ? "All roles" : banner.audience} · {banner.isActive ? "Active" : "Hidden"}
                {banner.productCode ? ` · ${banner.productCode}` : ""}
                {banner.includeFeaturedPrograms ? " · + auto programs" : ""}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" size="icon" variant="ghost" disabled={index === 0} onClick={() => void moveBanner(index, -1)}>
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={index === banners.length - 1}
                onClick={() => void moveBanner(index, 1)}
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
              <Button type="button" size="icon" variant="ghost" onClick={() => startEdit(banner)}>
                <Pencil className="h-4 w-4" />
              </Button>
              <Button type="button" size="icon" variant="ghost" onClick={() => void remove(banner)}>
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div ref={formRef} className="scroll-mt-4 rounded-2xl border bg-white p-5 space-y-4">
        <h3 className="font-semibold text-slate-900">{editingId ? "Edit banner" : "New banner"}</h3>

        <div className="grid gap-3 sm:grid-cols-2">
          <div
            className="relative overflow-hidden rounded-2xl p-4 text-white aspect-[2/1]"
            style={{ background: previewGradient }}
          >
            {mobilePreviewSrc ? (
              <img
                src={mobilePreviewSrc}
                alt=""
                className="absolute inset-0 h-full w-full object-contain object-center"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : null}
            <div className="absolute inset-0 bg-black/35" />
            <div className="relative">
              <p className="text-[10px] font-bold uppercase tracking-wide opacity-90">Mobile preview</p>
              {form.eyebrow ? <p className="text-xs font-bold uppercase tracking-wide opacity-90 mt-1">{form.eyebrow}</p> : null}
              <h4 className="text-lg font-extrabold mt-1">{form.title || "Banner title"}</h4>
              <p className="text-xs opacity-90 mt-1">{form.subtitle || "Subtitle text"}</p>
            </div>
          </div>
          <div
            className="relative overflow-hidden rounded-2xl p-4 text-white aspect-[16/4.5]"
            style={{ background: previewGradient }}
          >
            {desktopPreviewSrc || mobilePreviewSrc ? (
              <img
                src={desktopPreviewSrc || mobilePreviewSrc}
                alt=""
                className="absolute inset-0 h-full w-full object-contain object-center"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : null}
            <div className="absolute inset-0 bg-black/35" />
            <div className="relative">
              <p className="text-[10px] font-bold uppercase tracking-wide opacity-90">Desktop preview</p>
              {form.eyebrow ? <p className="text-xs font-bold uppercase tracking-wide opacity-90 mt-1">{form.eyebrow}</p> : null}
              <h4 className="text-lg font-extrabold mt-1">{form.title || "Banner title"}</h4>
              {form.ctaAction !== "none" && form.ctaLabel ? (
                <span className="vd-on-dark-cta inline-flex items-center gap-2 mt-3 rounded-full px-3 py-1.5 text-xs font-bold">
                  <PreviewIcon className="h-3.5 w-3.5" />
                  {form.ctaLabel}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Title</Label>
          <Input value={String(form.title || "")} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Subtitle</Label>
          <Textarea value={String(form.subtitle || "")} onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label>Eyebrow (optional)</Label>
          <Input value={String(form.eyebrow || "")} onChange={(e) => setForm((f) => ({ ...f, eyebrow: e.target.value }))} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl border p-3">
            <Label>Mobile app banner</Label>
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Recommended size: <span className="font-semibold text-slate-900">{BANNER_IMAGE_SIZE_HINT}</span>
            </p>
            <Input
              type="file"
              accept="image/*"
              className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-slate-200"
              disabled={uploadingMobileImage}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                await uploadImage(file, "bannerImageUrl", setUploadingMobileImage);
              }}
            />
            {uploadingMobileImage ? <p className="text-xs text-muted-foreground">Uploading mobile image…</p> : null}
            <Input
              value={String(form.bannerImageUrl || "")}
              onChange={(e) => setForm((f) => ({ ...f, bannerImageUrl: e.target.value }))}
              placeholder="Or paste URL /uploads/dashboard-banners/..."
            />
            {mobilePreviewSrc ? (
              <div className="flex items-center gap-3 rounded-lg border bg-slate-50 p-2">
                <img src={mobilePreviewSrc} alt="" className="h-14 w-24 rounded-md object-cover" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setForm((f) => ({ ...f, bannerImageUrl: "" }))}
                >
                  Remove
                </Button>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">Used on the phone/tablet app. Leave empty to use the gradient.</p>
          </div>

          <div className="space-y-2 rounded-xl border p-3">
            <Label>Desktop app banner</Label>
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              Recommended size: <span className="font-semibold text-slate-900">{DESKTOP_BANNER_IMAGE_SIZE_HINT}</span>
            </p>
            <Input
              type="file"
              accept="image/*"
              className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-slate-200"
              disabled={uploadingDesktopImage}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                await uploadImage(file, "desktopBannerImageUrl", setUploadingDesktopImage);
              }}
            />
            {uploadingDesktopImage ? <p className="text-xs text-muted-foreground">Uploading desktop image…</p> : null}
            <Input
              value={String(form.desktopBannerImageUrl || "")}
              onChange={(e) => setForm((f) => ({ ...f, desktopBannerImageUrl: e.target.value }))}
              placeholder="Or paste URL /uploads/dashboard-banners/..."
            />
            {desktopPreviewSrc ? (
              <div className="flex items-center gap-3 rounded-lg border bg-slate-50 p-2">
                <img src={desktopPreviewSrc} alt="" className="h-10 w-28 rounded-md object-cover" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setForm((f) => ({ ...f, desktopBannerImageUrl: "" }))}
                >
                  Remove
                </Button>
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Used on the desktop/EXE app. If empty, the mobile image is shown instead.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Label>Button label</Label>
          <Input value={String(form.ctaLabel || "")} onChange={(e) => setForm((f) => ({ ...f, ctaLabel: e.target.value }))} />
        </div>

        <div className="space-y-2">
          <Label>Button action</Label>
          <div className="flex flex-wrap gap-2">
            {CTA_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={form.ctaAction === opt.id ? "default" : "outline"}
                onClick={() => setForm((f) => ({ ...f, ctaAction: opt.id }))}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>

        {form.ctaAction === "open_product" ? (
          <div className="space-y-2">
            <Label>Product code</Label>
            <Input
              value={String(form.productCode || "")}
              onChange={(e) => setForm((f) => ({ ...f, productCode: e.target.value.toUpperCase() }))}
              placeholder="IIT_PRIME"
            />
          </div>
        ) : null}

        <div className="space-y-2">
          <Label>Audience</Label>
          <div className="flex flex-wrap gap-2">
            {AUDIENCE_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={form.audience === opt.id ? "default" : "outline"}
                onClick={() => setForm((f) => ({ ...f, audience: opt.id }))}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Gradient</Label>
          <div className="flex flex-wrap gap-3">
            {BANNER_GRADIENT_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="text-left"
                onClick={() => setForm((f) => ({ ...f, gradientColors: preset.colors }))}
              >
                <div className="h-8 w-16 rounded-lg" style={{ background: gradientColorsToCss(preset.colors) }} />
                <span className="text-xs text-muted-foreground">{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Icon</Label>
          <div className="flex flex-wrap gap-2">
            {BANNER_ICON_OPTIONS.map((icon) => {
              const Icon = bannerIconToLucide(icon);
              return (
                <Button
                  key={icon}
                  type="button"
                  size="icon"
                  variant={form.icon === icon ? "default" : "outline"}
                  onClick={() => setForm((f) => ({ ...f, icon }))}
                >
                  <Icon className="h-4 w-4" />
                </Button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <Label>Active</Label>
          <Switch checked={form.isActive !== false} onCheckedChange={(isActive) => setForm((f) => ({ ...f, isActive }))} />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div>
            <Label>Also append school program slides</Label>
            <p className="text-xs text-muted-foreground">
              Extra slides from each school's licensed products (usually leave off — all banners above are already editable).
            </p>
          </div>
          <Switch
            checked={form.includeFeaturedPrograms === true}
            onCheckedChange={(includeFeaturedPrograms) => setForm((f) => ({ ...f, includeFeaturedPrograms }))}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : editingId ? "Save changes" : "Add banner"}
          </Button>
          {editingId ? (
            <Button type="button" variant="outline" onClick={startNew}>
              Cancel edit
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
