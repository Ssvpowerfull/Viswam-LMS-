import { deleteChannelContent } from "@/lib/super-admin/content-catalog";
import { loadErrorMessage } from "@/lib/http-error";
import { LoadError } from "@/components/LoadError";
import { Fragment, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Loader2,
  Plus,
  Trash2,
  Upload,
  Shield,
  Play,
  Lock,
  Users,
  Filter,
  Eye,
  Grid3X3,
  LayoutList,
  Film,
  Search,
  HardDrive,
  CheckCircle2,
  CloudUpload,
  Pencil,
} from "lucide-react";
import { formatFileSize } from "@/lib/format-bytes";
import { MAX_OTT_VIDEO_UPLOAD_BYTES, MAX_OTT_VIDEO_UPLOAD_GB } from "@/lib/ott/upload-limits";
import { API_BASE_URL, resolveLargeUploadApiBaseUrl } from "@/lib/api-config";
import { resolveMediaUrl } from "@/lib/media-url";
import { EduOTTVideoPlayerDialog } from "@/components/eduott/EduOTTVideoPlayerDialog";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import { useOttCatalogPreview } from "@/hooks/useOttCatalogPreview";
import { fetchProducts, productLabel, isLevelBasedProduct, productStructureSlotLabel, type Product } from "@/lib/products";
import { isAbacusProductRef } from "@/lib/abacus-product";
import { fetchPathTopicFolders, type PathTopicFolder } from "@/lib/super-admin/path-topic-folders";
import { fetchAbacusCatalog, sanitizeAbacusCatalog, type AbacusCategory } from "@/lib/abacus-api";
import { abacusVideoSlotLabel, groupAbacusVideos, resolveAbacusVideoSlot } from "@/lib/abacus-video-groups";
import {
  catalogItemMatchesSubjectFilter,
  classFilterValuesMatch,
  extractPlainSubjectName,
  resolveCatalogSubjectName,
  uniqueCatalogSubjectFilterLabels,
} from "@/lib/subject-names";
import { useToast } from "@/hooks/use-toast";
import { OttMonthlyQuotaCard } from "@/components/ott/OttMonthlyQuotaCard";
import { fetchSchoolOttAccessVideos, type SchoolOttQuota } from "@/lib/ott/quota-api";
import ProductSubjectPicker, {
  type ProductSubjectSelection,
} from "@/components/super-admin/ProductSubjectPicker";
import { OttSchoolAccessEditor } from "@/components/super-admin/OttSchoolAccessEditor";
import { OttDeliverySettings } from "@/components/super-admin/OttDeliverySettings";
import {
  ensureRestrictionsShape,
  normalizeOttRestrictionsForSave,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from "@/lib/ott-restrictions";
import { isYoutubeContent } from "@/lib/learning-path-content";
import {
  sortByCatalogOrder,
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from "@/lib/catalog-order";
import {
  interpretOttProvisionOnCreate,
  interpretOttProvisionSync,
  ottUploadBannerFromOutcome,
  type OttProvisionPayload,
} from "@/lib/ott-provision";
import { OttPublishScheduleFields } from "@/components/super-admin/OttPublishScheduleFields";
import {
  buildPublishSchedulePayload,
  DEFAULT_OTT_PUBLISH_FORM,
  formatWeeklyScheduleSummary,
  publishScheduleToForm,
  publishStateBadgeClass,
  publishStateLabel,
  validatePublishScheduleForm,
  type OttPublishSchedule,
  type OttPublishScheduleForm,
  type OttPublishState,
} from "@/lib/ott-publish-schedule";

type SchoolRow = { _id: string; name: string; adminEmail?: string; restrictions: OttRestrictionsPayload };
type OttRow = {
  _id: string;
  title: string;
  chapter?: string;
  fileUrl: string;
  downloadUrl?: string;
  streamVideoId?: string;
  subtitleUrl?: string;
  subtitleLanguage?: string;
  size?: number;
  fileSizeBytes?: number;
  maxStreamQuality?: string;
  productCode?: string;
  subject?: { name?: string };
  classNumber?: string;
  catalogOrder?: number;
  createdAt?: string;
  publishSchedule?: OttPublishSchedule;
  publishState?: OttPublishState;
  abacusCategory?: string;
  abacusLevel?: string;
};

type OttRestrictions = OttRestrictionsPayload;

const PLANS = ["basic", "standard", "premium", "enterprise"];
const STATUSES = [
  { value: "active", label: "Active", className: "bg-emerald-100 text-emerald-800" },
  { value: "throttled", label: "Throttled", className: "bg-amber-100 text-amber-800" },
  { value: "suspended", label: "Suspended", className: "bg-red-100 text-red-800" },
];

const NEW_CHAPTER = "__new__";

export default function SuperAdminOttStudio() {
  const { toast } = useToast();

  /** Permanent: the server deletes the Bunny Stream copy and the uploaded file (F-9). */
  const deleteOttVideo = async (v: { _id: string; title: string }) => {
    if (!confirm(`Delete "${v.title}" permanently?\n\nThe video, its Bunny Stream copy and the uploaded file are removed. This can't be undone.`)) return false;
    const res = await deleteChannelContent(v._id);
    if (!res.ok) {
      toast({ title: "Video not deleted", description: res.message || "Please try again.", variant: "destructive" });
      return false;
    }
    return true;
  };
  const [products, setProducts] = useState<Product[]>([]);
  const [productsError, setProductsError] = useState("");
  const [videos, setVideos] = useState<OttRow[]>([]);
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [restrictions, setRestrictions] = useState<OttRestrictions | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [catalogClassFilter, setCatalogClassFilter] = useState("all");
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [studioError, setStudioError] = useState("");
  const [abacusError, setAbacusError] = useState("");
  const [abacusCategoryFilter, setAbacusCategoryFilter] = useState("all");
  const [abacusLevelFilter, setAbacusLevelFilter] = useState("all");
  const [catalogProductFilter, setCatalogProductFilter] = useState("all");
  const [catalogSubjectFilter, setCatalogSubjectFilter] = useState("all");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogView, setCatalogView] = useState<"grid" | "list">("grid");
  const [studioTab, setStudioTab] = useState<"upload" | "restrictions" | "catalog">("upload");
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [editingVideo, setEditingVideo] = useState<{
    id: string;
    title: string;
    chapter: string;
    schedule: OttPublishScheduleForm;
  } | null>(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [replaceOrderContentId, setReplaceOrderContentId] = useState<string | null>(null);

  useEffect(() => {
    const applyOttTab = (raw: string | null) => {
      if (raw === "upload" || raw === "restrictions" || raw === "catalog") {
        setStudioTab(raw);
      }
    };
    try {
      const params = new URLSearchParams(window.location.search);
      applyOttTab(params.get("sa_ott_tab"));
      const fromSession = sessionStorage.getItem("superAdminOttTab");
      if (fromSession) applyOttTab(fromSession);
    } catch {
      /* ignore */
    }
    const onOttTab = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: string }>).detail?.tab;
      if (tab) applyOttTab(tab);
    };
    window.addEventListener("viswam-sa-ott-tab", onOttTab);
    return () => window.removeEventListener("viswam-sa-ott-tab", onOttTab);
  }, []);

  const [lastAddedMessage, setLastAddedMessage] = useState<{
    title: string;
    productName: string;
    subject: string;
    classNumber: string;
    sizeLabel: string;
    scheduled: boolean;
    banner: import("@/lib/ott-provision").OttUploadBanner;
  } | null>(null);
  const {
    previewVideo,
    streamPlayer,
    previewLoading,
    openPreview,
    closePreview,
    setPreviewVideo,
  } = useOttCatalogPreview();
  const [contentTarget, setContentTarget] = useState<Partial<ProductSubjectSelection>>({});
  const [chapterFolders, setChapterFolders] = useState<PathTopicFolder[]>([]);
  const [chapterFolderId, setChapterFolderId] = useState(NEW_CHAPTER);
  const uploadProductCode = contentTarget.productCode || "";
  const uploadIsAbacus = isAbacusProductRef(
    uploadProductCode,
    products.find((p) => p.code === uploadProductCode)?.name,
  );
  const pickedChapter = uploadIsAbacus ? null : chapterFolders.find((f) => f._id === chapterFolderId) ?? null;
  // Same as the Windows form: the program's Paths folders are its chapters.
  useEffect(() => {
    setChapterFolders([]);
    setChapterFolderId(NEW_CHAPTER);
    if (!uploadProductCode || uploadIsAbacus) return;
    let cancelled = false;
    fetchPathTopicFolders(uploadProductCode)
      .then((rows) => {
        if (cancelled) return;
        const active = rows
          .filter((f) => f.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
        setChapterFolders(active);
        if (active.length) setChapterFolderId(active[0]._id);
      })
      .catch(() => {
        /* no list: the typed chapter name still works */
      });
    return () => {
      cancelled = true;
    };
  }, [uploadProductCode, uploadIsAbacus]);
  const [form, setForm] = useState({
    chapter: "",
    title: "",
    fileUrl: "",
    fileSizeBytes: 0,
    maxStreamQuality: "720p",
    schedule: { ...DEFAULT_OTT_PUBLISH_FORM },
  });
  const headers = () => ({
    Authorization: `Bearer ${localStorage.getItem("authToken") || ""}`,
  });
  const jsonHeaders = () => ({
    ...headers(),
    "Content-Type": "application/json",
  });

  const probeClientFileSize = async (fileUrl: string): Promise<number> => {
    const url = resolveMediaUrl(fileUrl);
    if (!url) return 0;
    try {
      const res = await fetch(url, { method: "HEAD" });
      const cl = res.headers.get("content-length");
      const n = cl ? parseInt(cl, 10) : 0;
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      return 0;
    }
  };

  // Records its own failure (never throws) so its 8 callers stay safe; the banner shows what failed (HUI-062).
  const loadVideosAndSchools = async () => {
    let v: Response;
    let sch: Response;
    try {
      [v, sch] = await Promise.all([
        fetch(`${API_BASE_URL}/api/super-admin/curriculum/channel-content?channel=ott`, {
          headers: jsonHeaders(),
        }),
        fetch(`${API_BASE_URL}/api/super-admin/ott/schools`, { headers: jsonHeaders() }),
      ]);
    } catch {
      setStudioError("Could not load OTT videos and schools. Check your connection and try again.");
      return;
    }
    const failed = [!v.ok && "videos", !sch.ok && "schools"].filter(Boolean);
    setStudioError(failed.length ? `Could not load ${failed.join(" and ")}.` : "");
    if (v.ok) {
      const j = await v.json();
      const rows: OttRow[] = j.data || [];
      const enriched = await Promise.all(
        rows.map(async (row) => {
          const existing = Number(row.size ?? row.fileSizeBytes) || 0;
          if (existing > 0) return { ...row, size: existing };
          const probed = await probeClientFileSize(row.fileUrl);
          return probed > 0 ? { ...row, size: probed } : row;
        }),
      );
      setVideos(sortVideosByChapter(enriched));
    }
    if (sch.ok) {
      const j = await sch.json();
      setSchools(j.data || []);
    }
  };

  const saveVideoTitle = async () => {
    if (!editingVideo) return;
    const nextTitle = editingVideo.title.trim();
    if (!nextTitle) {
      toast({
        title: "Title required",
        description: "Enter a video name before saving.",
        variant: "destructive",
      });
      return;
    }
    const scheduleError = validatePublishScheduleForm(editingVideo.schedule);
    if (scheduleError) {
      toast({ title: "Invalid schedule", description: scheduleError, variant: "destructive" });
      return;
    }
    setSavingTitle(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/super-admin/curriculum/channel-content/${editingVideo.id}`,
        {
          method: "PUT",
          headers: jsonHeaders(),
          body: JSON.stringify({
            title: nextTitle,
            chapter: editingVideo.chapter.trim(),
            publishSchedule: buildPublishSchedulePayload(editingVideo.schedule),
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: "Could not update title",
          description: json.message || "Try again in a moment.",
          variant: "destructive",
        });
        return;
      }
      if (previewVideo?._id === editingVideo.id) {
        setPreviewVideo((prev) => (prev ? { ...prev, title: nextTitle } : null));
      }
      setEditingVideo(null);
      toast({ title: "Video updated" });
      await loadVideosAndSchools();
    } finally {
      setSavingTitle(false);
    }
  };

  const syncOttToCloud = async (video: OttRow) => {
    setSyncingId(video._id);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/super-admin/ott/content/${video._id}/provision`,
        { method: "POST", headers: jsonHeaders(), body: "{}" },
      );
      const json = await res.json().catch(() => ({}));
      const provision = json.provision as OttProvisionPayload | undefined;
      if (!res.ok) {
        toast({
          title: "Could not publish video",
          description: json.message || "Try again in a moment.",
          variant: "destructive",
        });
        return;
      }
      const outcome = interpretOttProvisionSync(provision);
      toast({
        title: outcome.title,
        description: outcome.description,
        variant: outcome.ok ? "default" : "destructive",
      });
      await loadVideosAndSchools();
    } finally {
      setSyncingId(null);
    }
  };

  const load = async () => {
    setLoading(true);
    const p = await fetchProducts({ strict: true })
      .then((list) => {
        setProductsError("");
        return list;
      })
      .catch((err: unknown) => {
        setProductsError(loadErrorMessage(err, "products")); // shown, not read as "no products" (F-7)
        return [] as Product[];
      });
    setProducts(p);
    const catalogRows = await fetchAbacusCatalog()
      .then((items) => sanitizeAbacusCatalog(items))
      .then((items) => {
        setAbacusError("");
        return items;
      })
      .catch(() => {
        setAbacusError("Could not load the Abacus catalog, so Abacus folders are missing below.");
        return [] as AbacusCategory[];
      });
    setAbacusCatalog(catalogRows);
    await loadVideosAndSchools();
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const [schoolQuota, setSchoolQuota] = useState<SchoolOttQuota | null>(null);
  const [quotaResetting, setQuotaResetting] = useState(false);
  const [accessVideos, setAccessVideos] = useState<VideoForAccess[]>([]);
  const [accessVideosMessage, setAccessVideosMessage] = useState("");
  const [accessVideosLoading, setAccessVideosLoading] = useState(false);

  const loadSchoolQuota = async (sid: string) => {
    const { fetchSuperAdminSchoolOttQuota } = await import("@/lib/ott/quota-api");
    setSchoolQuota(await fetchSuperAdminSchoolOttQuota(sid));
  };

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      setSchoolQuota(null);
      setAccessVideos([]);
      setAccessVideosMessage("");
      return;
    }
    fetch(`${API_BASE_URL}/api/super-admin/ott/schools/${schoolId}/restrictions`, {
      headers: jsonHeaders(),
    })
      .then((r) => r.json())
      .then((j) => setRestrictions(ensureRestrictionsShape(j.data || null)));
    void loadSchoolQuota(schoolId);
    setAccessVideosLoading(true);
    void fetchSchoolOttAccessVideos(schoolId).then(({ videos: rows, message }) => {
      setAccessVideos(rows);
      setAccessVideosMessage(message || "");
      setAccessVideosLoading(false);
    });
  }, [schoolId]);

  const viewingAbacusCatalog = useMemo(() => {
    if (catalogProductFilter === "all") return false;
    const product = products.find((p) => p.code === catalogProductFilter);
    return isAbacusProductRef(product?.code, product?.name);
  }, [catalogProductFilter, products]);

  const filteredVideos = useMemo(() => {
    const term = catalogSearch.trim().toLowerCase();
    const filtered = videos.filter((v) => {
      if (catalogProductFilter !== "all") {
        const code = String(v.productCode || "").trim();
        if (code !== catalogProductFilter) return false;
      }
      if (viewingAbacusCatalog) {
        const slot = resolveAbacusVideoSlot(v, abacusCatalog);
        if (
          abacusCategoryFilter !== "all" &&
          slot.category.toLowerCase() !== abacusCategoryFilter.toLowerCase()
        ) {
          return false;
        }
        if (
          abacusLevelFilter !== "all" &&
          slot.level.toLowerCase() !== abacusLevelFilter.toLowerCase()
        ) {
          return false;
        }
      } else if (
        catalogClassFilter !== "all" &&
        !classFilterValuesMatch(String(v.classNumber || ""), catalogClassFilter)
      ) {
        return false;
      }
      if (!viewingAbacusCatalog && catalogSubjectFilter !== "all") {
        if (!catalogItemMatchesSubjectFilter(v, catalogSubjectFilter)) {
          return false;
        }
      }
      if (term) {
        const haystack = [
          v.title,
          v.chapter,
          v.subject?.name,
          v.classNumber != null ? `class ${v.classNumber}` : "",
          v.productCode,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
    const ordered = viewingAbacusCatalog ? sortByCatalogOrder(filtered) : sortVideosByChapter(filtered);
    if (!viewingAbacusCatalog) return ordered;
    return groupAbacusVideos(ordered, abacusCatalog).flatMap((group) =>
      group.levels.flatMap((level) => level.items),
    );
  }, [
    videos,
    catalogClassFilter,
    catalogProductFilter,
    catalogSubjectFilter,
    catalogSearch,
    viewingAbacusCatalog,
    abacusCatalog,
    abacusCategoryFilter,
    abacusLevelFilter,
  ]);

  const catalogFilterProduct = useMemo(() => {
    if (catalogProductFilter === "all") return null;
    return products.find((p) => p.code === catalogProductFilter) ?? null;
  }, [catalogProductFilter, products]);

  const catalogLevelBased = isLevelBasedProduct(catalogFilterProduct);
  const catalogSlotWord = catalogLevelBased ? "Level" : "Class";
  const catalogSlotPlural = catalogLevelBased ? "levels" : "classes";
  const catalogTagPlural = catalogLevelBased ? "categories" : "subjects";

  const slotLabelForProduct = (productCode: string | undefined, classNumber: string | number | undefined) =>
    productStructureSlotLabel(
      products.find((p) => p.code === productCode),
      classNumber,
    );

  const catalogSubjectNames = useMemo(() => {
    const rawNames: string[] = [];
    videos.forEach((v) => {
      if (
        catalogClassFilter !== "all" &&
        !classFilterValuesMatch(String(v.classNumber || ""), catalogClassFilter)
      ) {
        return;
      }
      const n = extractPlainSubjectName(resolveCatalogSubjectName(v));
      if (n) rawNames.push(n);
    });
    return uniqueCatalogSubjectFilterLabels(rawNames);
  }, [videos, catalogClassFilter]);

  useEffect(() => {
    setCatalogSubjectFilter("all");
  }, [catalogClassFilter, catalogProductFilter]);

  useEffect(() => {
    setAbacusCategoryFilter("all");
    setAbacusLevelFilter("all");
  }, [catalogProductFilter]);

  useEffect(() => {
    setAbacusLevelFilter("all");
  }, [abacusCategoryFilter]);

  const abacusCategoryOptions = useMemo(() => {
    if (!viewingAbacusCatalog) return [];
    return groupAbacusVideos(
      videos.filter((v) => String(v.productCode || "") === catalogProductFilter),
      abacusCatalog,
    ).map((group) => group.label);
  }, [viewingAbacusCatalog, videos, catalogProductFilter, abacusCatalog]);

  const abacusLevelOptions = useMemo(() => {
    if (!viewingAbacusCatalog) return [];
    const groups = groupAbacusVideos(
      videos.filter((v) => String(v.productCode || "") === catalogProductFilter),
      abacusCatalog,
    );
    const source =
      abacusCategoryFilter === "all"
        ? groups
        : groups.filter((group) => group.label.toLowerCase() === abacusCategoryFilter.toLowerCase());
    const labels = source.flatMap((group) => group.levels.map((level) => level.label));
    return [...new Set(labels)];
  }, [viewingAbacusCatalog, videos, catalogProductFilter, abacusCatalog, abacusCategoryFilter]);

  const catalogProductOptions = useMemo(() => {
    const codes = new Set<string>();
    videos.forEach((v) => {
      const code = String(v.productCode || "").trim();
      if (code) codes.add(code);
    });
    return [...codes]
      .sort()
      .map((code) => ({ code, label: productLabel(code, products) || code }));
  }, [videos, products]);

  const previewMeta = (v: OttRow) => ({
    fileSizeBytes: Number(v.size ?? v.fileSizeBytes) || 0,
    classNumber: v.classNumber,
    subjectName: extractPlainSubjectName(v.subject?.name || ""),
    maxStreamQuality: v.maxStreamQuality,
    productCode: v.productCode,
  });

  const catalogTotalBytes = useMemo(
    () => videos.reduce((s, v) => s + (Number(v.size ?? v.fileSizeBytes) || 0), 0),
    [videos],
  );

  const videoClassNumbers = useMemo(() => {
    const nums = new Set<string>();
    videos.forEach((v) => {
      if (v.classNumber) nums.add(String(v.classNumber));
    });
    return [...nums].sort((a, b) => Number(a) - Number(b));
  }, [videos]);

  const uploadVideoFile = async (selected: File): Promise<{ fileUrl: string; fileSizeBytes: number } | null> => {
    const maxBytes = MAX_OTT_VIDEO_UPLOAD_BYTES;
    if (selected.size > maxBytes) {
      toast({
        title: "File too large",
        description: `Maximum upload size is ${MAX_OTT_VIDEO_UPLOAD_GB} GB (${formatFileSize(selected.size)} selected).`,
        variant: "destructive",
      });
      return null;
    }
    const fd = new FormData();
    fd.append("file", selected);
    fd.append("contentType", "Video");
    const uploadBase = resolveLargeUploadApiBaseUrl();
    const url = `${uploadBase}/api/super-admin/content/upload-file?contentType=Video`;
    const authHeaders = headers();

    const json = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.timeout = 60 * 60 * 1000;
      Object.entries(authHeaders).forEach(([key, value]) => xhr.setRequestHeader(key, value));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          setUploadProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          try {
            const errJson = JSON.parse(xhr.responseText || "{}") as { message?: string };
            reject(new Error(errJson.message || `Upload failed (HTTP ${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (HTTP ${xhr.status})`));
          }
          return;
        }
        try {
          resolve(JSON.parse(xhr.responseText || "{}"));
        } catch {
          resolve({});
        }
      };
      xhr.onerror = () => reject(new Error("Network error during upload"));
      xhr.ontimeout = () => reject(new Error("Upload timed out — try again on a stable connection"));
      xhr.send(fd);
    }).catch((err: unknown) => {
      toast({
        title: "Upload failed",
        description:
          (err instanceof Error ? err.message : "Network error") +
          (uploadBase !== API_BASE_URL
            ? ""
            : " Large videos must upload directly to the API server (not through the web proxy)."),
        variant: "destructive",
      });
      return null;
    });

    if (!json) {
      return null;
    }

    if (json.fileUrl) {
      const bytes = Number(json.size) || selected.size || 0;
      setUploadProgress(100);
      return { fileUrl: String(json.fileUrl), fileSizeBytes: bytes };
    }
    toast({
      title: "Upload failed",
      description: String(json.message || "Could not upload video to server"),
      variant: "destructive",
    });
    return null;
  };

  const handleUploadFile = async () => {
    if (!file) return;
    setUploading(true);
    setUploadProgress(0);
    const uploaded = await uploadVideoFile(file);
    setUploading(false);
    setUploadProgress(0);
    if (uploaded) {
      setForm((f) => ({ ...f, fileUrl: uploaded.fileUrl, fileSizeBytes: uploaded.fileSizeBytes }));
      toast({
        title: "Uploaded",
        description: `Ready to add (${formatFileSize(uploaded.fileSizeBytes)})`,
      });
    }
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentTarget.classNumber) {
      toast({ title: "Select a class", variant: "destructive" });
      return;
    }
    if (!contentTarget.catalogSubject || !contentTarget.subjectId) {
      toast({
        title: "Select product & subject",
        description: "Set up curriculum for that class if the subject is not linked yet.",
        variant: "destructive",
      });
      return;
    }
    let fileUrl = form.fileUrl.trim();
    let fileSizeBytes = form.fileSizeBytes;

    if (!fileUrl) {
      toast({
        title: "Upload required",
        description: "Upload the video file first, then add it to the catalog.",
        variant: "destructive",
      });
      return;
    }
    if (isYoutubeContent({ fileUrl })) {
      toast({
        title: "YouTube not allowed",
        description: "OTT videos must be uploaded files, not YouTube links.",
        variant: "destructive",
      });
      return;
    }
    const scheduleError = validatePublishScheduleForm(form.schedule);
    if (scheduleError) {
      toast({ title: "Invalid schedule", description: scheduleError, variant: "destructive" });
      return;
    }
    setSaving(true);
    const res = await fetch(`${API_BASE_URL}/api/super-admin/curriculum/channel-content`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({
        contentChannel: "ott",
        productCode: contentTarget.productCode,
        subjectId: contentTarget.subjectId,
        classNumber: contentTarget.classNumber,
        abacusCategory: contentTarget.abacusCategory || "",
        abacusLevel: contentTarget.abacusLevel || "",
        chapter: pickedChapter ? pickedChapter.name : form.chapter.trim(),
        ...(pickedChapter ? { pathTopicFolderId: pickedChapter._id } : {}),
        title: form.title,
        fileUrl,
        size: fileSizeBytes,
        maxStreamQuality: form.maxStreamQuality,
        replacesContentId: replaceOrderContentId || undefined,
        publishSchedule: buildPublishSchedulePayload(form.schedule),
      }),
    });
    setSaving(false);
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setReplaceOrderContentId(null);
      const addedTitle = form.title.trim() || "Untitled";
      const productName =
        products.find((p) => p.code === contentTarget.productCode)?.name ||
        contentTarget.productCode ||
        "Product";
      const subjectLabel = contentTarget.catalogSubject || "Subject";
      const classLabel = contentTarget.classNumber || "";
      const sizeLabel = formatFileSize(fileSizeBytes);

      const provision = json.provision as OttProvisionPayload | undefined;
      const outcome = interpretOttProvisionOnCreate(provision, addedTitle);
      const banner = ottUploadBannerFromOutcome(outcome, {
        videoTitle: addedTitle,
        productName,
        subject: subjectLabel,
        classNumber: classLabel,
        sizeLabel,
        scheduled: form.schedule.mode !== "immediate",
      });

      setLastAddedMessage({
        title: addedTitle,
        productName,
        subject: subjectLabel,
        classNumber: classLabel,
        sizeLabel,
        scheduled: form.schedule.mode !== "immediate",
        banner,
      });

      if (outcome.kind === "pending") {
        toast({
          title: outcome.title,
          description: outcome.description,
          variant: "destructive",
        });
      }

      if (outcome.kind === "processing") {
        window.setTimeout(() => void loadVideosAndSchools(), 8000);
        window.setTimeout(() => void loadVideosAndSchools(), 20000);
      }

      setForm((f) => ({
        ...f,
        chapter: "",
        title: "",
        fileUrl: "",
        fileSizeBytes: 0,
        schedule: { ...DEFAULT_OTT_PUBLISH_FORM },
      }));
      setFile(null);
      setContentTarget((prev) => ({
        ...prev,
        catalogSubject: "",
        classNumber: "",
        subjectId: "",
      }));
      loadVideosAndSchools();
    } else {
      toast({ title: "Failed", description: json.message, variant: "destructive" });
    }
  };

  const saveRestrictions = async () => {
    if (!schoolId || !restrictions) return;
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/ott/schools/${schoolId}/restrictions`,
      {
        method: "PUT",
        headers: jsonHeaders(),
        body: JSON.stringify(normalizeOttRestrictionsForSave(restrictions)),
      },
    );
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      toast({ title: "Restrictions saved" });
      setRestrictions(json.data);
      await loadSchoolQuota(schoolId);
    } else {
      toast({ title: "Failed", description: json.message, variant: "destructive" });
    }
  };

  const resetSchoolQuota = async () => {
    if (!schoolId) return;
    if (
      !window.confirm(
        "Reset this school's OTT download quota for the current month? Students can download again within the GB limit.",
      )
    ) {
      return;
    }
    setQuotaResetting(true);
    const { resetSuperAdminSchoolOttQuota } = await import("@/lib/ott/quota-api");
    const result = await resetSuperAdminSchoolOttQuota(schoolId);
    setQuotaResetting(false);
    if (result.ok) {
      toast({ title: result.message || "Quota reset" });
      if (result.quota) setSchoolQuota(result.quota);
      else await loadSchoolQuota(schoolId);
    } else {
      toast({ title: "Failed", description: result.message, variant: "destructive" });
    }
  };

  const statusMeta = STATUSES.find((s) => s.value === restrictions?.status);

  return (
    <div className="viswam-ott-admin-cinema">
      {studioError || abacusError || productsError ? (
        <LoadError className="m-4" message={[productsError, studioError, abacusError].filter(Boolean).join(" ")} onRetry={() => void load()} />
      ) : null}
      <section className="viswam-ott-admin-hero">
        <div className="viswam-ott-admin-hero-inner">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-400/90 mb-2">
            Premium streaming
          </p>
          <h1 className="viswam-ott-admin-hero-title">Viswam OTT Studio</h1>
          <p className="viswam-ott-admin-hero-sub">
            Upload cinematic lessons, configure school access, and curate your platform catalog — like a
            premium OTT control room.
          </p>
        </div>
      </section>

      <div className="viswam-ott-admin-tabs" role="tablist">
        {(
          [
            { id: "upload" as const, label: "Upload" },
            { id: "restrictions" as const, label: "School access" },
            { id: "catalog" as const, label: "Catalog" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={studioTab === t.id}
            className={cn("viswam-ott-admin-tab", studioTab === t.id && "viswam-ott-admin-tab-active")}
            onClick={() => {
              setStudioTab(t.id);
              if (t.id !== "upload") setLastAddedMessage(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="viswam-ott-admin-notice px-4 sm:px-6">
        <Lock className="h-5 w-5 text-[var(--brand-gold)] shrink-0 mt-0.5" />
        <div className="space-y-1 text-left">
          <p className="font-semibold text-white">Strict student visibility</p>
          <ul className="list-disc pl-4 text-slate-400 space-y-0.5 text-sm">
            <li>
              Only students in the <strong className="text-slate-200">same class</strong> see videos in EduOTT.
            </li>
            <li>
              Product must be in the class library with a valid school license.
            </li>
            <li>Server-side OTT plan limits always apply.</li>
          </ul>
        </div>
      </div>

      <div className="viswam-ott-admin-body space-y-6">
      {studioTab === "upload" && (
        <div className="viswam-ott-admin-panel max-w-2xl mx-auto">
        <Card className="border-0 bg-transparent shadow-none">
          <CardHeader className="px-0 pt-0 pb-4">
            <CardTitle className="viswam-ott-upload-title text-lg flex items-center justify-center gap-2">
              <Play className="h-5 w-5 text-[var(--brand-gold)]" />
              Upload OTT video
            </CardTitle>
            <p className="viswam-ott-upload-sub text-sm font-normal text-center">
              Choose product, subject, and class in order — then upload your video file.
            </p>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            <form onSubmit={handleSaveVideo} className="viswam-ott-upload-form space-y-4">
              <ProductSubjectPicker
                products={products}
                value={contentTarget}
                onChange={setContentTarget}
                className="ott-picker-mint"
                chapterLabel={pickedChapter ? pickedChapter.name : form.chapter.trim()}
                chapterStep={
                  <div className="space-y-2">
                    {chapterFolders.length ? (
                      <Select value={chapterFolderId} onValueChange={setChapterFolderId}>
                        <SelectTrigger className="h-11 bg-white border-slate-200 shadow-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {chapterFolders.map((f) => (
                            <SelectItem key={f._id} value={f._id}>
                              {f.name}
                            </SelectItem>
                          ))}
                          <SelectItem value={NEW_CHAPTER}>+ New chapter</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : null}
                    {!pickedChapter ? (
                      <Input
                        className="h-11 bg-white border-slate-200 shadow-sm"
                        value={form.chapter}
                        onChange={(e) => setForm((f) => ({ ...f, chapter: e.target.value }))}
                        placeholder={chapterFolders.length ? "New chapter name" : "Chapter name, e.g. Chapter 1 — Introduction"}
                      />
                    ) : null}
                  </div>
                }
              />
              {uploadIsAbacus ? (
                <div className="viswam-ott-mint-field space-y-1">
                  <Label>Chapter name</Label>
                  <Input
                    value={form.chapter}
                    onChange={(e) => setForm((f) => ({ ...f, chapter: e.target.value }))}
                    placeholder="e.g. Chapter 1 — Introduction"
                  />
                </div>
              ) : null}
              <div className="viswam-ott-mint-field space-y-1">
                <Label>Video title</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Parts of speech"
                />
              </div>
              <div className="viswam-ott-mint-field space-y-2">
                <Label>Video file</Label>
                <Input
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setFile(picked);
                    if (picked) {
                      setForm((f) => ({ ...f, fileSizeBytes: picked.size }));
                    }
                  }}
                />
                {file ? (
                  <p className="text-xs text-slate-600 flex items-center gap-1">
                    <HardDrive className="h-3.5 w-3.5" />
                    Selected: {file.name} · {formatFileSize(file.size)}
                  </p>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!file || uploading}
                  onClick={handleUploadFile}
                  className="viswam-ott-btn-upload-outline"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Upload className="h-4 w-4 mr-2" />
                  )}
                  {uploading ? `Uploading ${uploadProgress}%` : "Upload video"}
                </Button>
                {uploading ? (
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      Sending {formatFileSize(file?.size || 0)} to server…
                    </p>
                  </div>
                ) : null}
                {form.fileUrl ? (
                  <p className="text-xs text-emerald-700 flex flex-wrap items-center gap-2">
                    <span className="truncate">Ready to publish</span>
                    <Badge variant="secondary" className="shrink-0 bg-emerald-100 text-emerald-900">
                      {formatFileSize(form.fileSizeBytes)}
                    </Badge>
                  </p>
                ) : null}
              </div>
              <div className="viswam-ott-mint-field space-y-1">
                <Label>Max quality</Label>
                <Select
                  value={form.maxStreamQuality}
                  onValueChange={(v) => setForm((f) => ({ ...f, maxStreamQuality: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="480p">480p</SelectItem>
                    <SelectItem value="720p">720p</SelectItem>
                    <SelectItem value="1080p">1080p</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <OttPublishScheduleFields
                value={form.schedule}
                onChange={(schedule) => setForm((f) => ({ ...f, schedule }))}
                disabled={saving || uploading}
              />
              {lastAddedMessage ? (
                <div
                  className={
                    lastAddedMessage.banner.tone === "pending"
                      ? "viswam-ott-added-banner rounded-xl border border-amber-300 bg-amber-50 px-4 py-4 flex gap-3"
                      : lastAddedMessage.banner.tone === "processing"
                        ? "viswam-ott-added-banner rounded-xl border border-sky-300 bg-sky-50 px-4 py-4 flex gap-3"
                        : "viswam-ott-added-banner rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-4 flex gap-3"
                  }
                  role="status"
                >
                  <CheckCircle2
                    className={
                      lastAddedMessage.banner.tone === "pending"
                        ? "h-6 w-6 shrink-0 text-amber-600 mt-0.5"
                        : lastAddedMessage.banner.tone === "processing"
                          ? "h-6 w-6 shrink-0 text-sky-600 mt-0.5"
                          : "h-6 w-6 shrink-0 text-emerald-600 mt-0.5"
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p
                      className={
                        lastAddedMessage.banner.tone === "pending"
                          ? "font-semibold text-amber-900"
                          : lastAddedMessage.banner.tone === "processing"
                            ? "font-semibold text-sky-900"
                            : "font-semibold text-emerald-900"
                      }
                    >
                      {lastAddedMessage.banner.headline}
                    </p>
                    <p
                      className={
                        lastAddedMessage.banner.tone === "pending"
                          ? "text-sm text-amber-800"
                          : lastAddedMessage.banner.tone === "processing"
                            ? "text-sm text-sky-800"
                            : "text-sm text-emerald-800"
                      }
                    >
                      {lastAddedMessage.banner.body}
                    </p>
                    <p
                      className={
                        lastAddedMessage.banner.tone === "pending"
                          ? "text-xs text-amber-700/90 flex flex-wrap gap-1 items-center"
                          : lastAddedMessage.banner.tone === "processing"
                            ? "text-xs text-sky-700/90 flex flex-wrap gap-1 items-center"
                            : "text-xs text-emerald-700/90 flex flex-wrap gap-1 items-center"
                      }
                    >
                      <span>{lastAddedMessage.productName}</span>
                      <span>·</span>
                      <span>{lastAddedMessage.subject}</span>
                      {lastAddedMessage.sizeLabel ? (
                        <>
                          <span>·</span>
                          <span>{lastAddedMessage.sizeLabel}</span>
                        </>
                      ) : null}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className={
                          lastAddedMessage.banner.tone === "pending"
                            ? "border-amber-400 text-amber-800 hover:bg-amber-100"
                            : lastAddedMessage.banner.tone === "processing"
                              ? "border-sky-400 text-sky-800 hover:bg-sky-100"
                              : "border-emerald-400 text-emerald-800 hover:bg-emerald-100"
                        }
                        onClick={() => setStudioTab("catalog")}
                      >
                        {lastAddedMessage.banner.showSyncHint ? "Open catalog" : "View in catalog"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-emerald-700"
                        onClick={() => setLastAddedMessage(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              <Button
                type="submit"
                disabled={saving}
                className="viswam-ott-btn-primary"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                Add to OTT catalog
              </Button>
            </form>
          </CardContent>
        </Card>
        </div>
      )}

      {studioTab === "restrictions" && (
        <div className="viswam-ott-admin-panel viswam-ott-restrictions-panel max-w-3xl mx-auto">
        <Card className="border-0 bg-transparent shadow-none">
          <CardHeader className="px-0 pt-0">
            <CardTitle className="text-lg flex items-center justify-center gap-2 text-emerald-950">
              <Shield className="h-5 w-5 text-emerald-600" />
              School OTT restrictions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label>School</Label>
              <Select value={schoolId || "_"} onValueChange={(v) => setSchoolId(v === "_" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select school" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_">Select…</SelectItem>
                  {schools.map((s) => (
                    <SelectItem key={s._id} value={s._id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {restrictions && statusMeta ? (
              <>
                <div className="flex flex-wrap gap-2 items-center">
                  <Badge className={statusMeta.className}>{statusMeta.label}</Badge>
                  <Badge variant="outline">Plan: {restrictions.plan}</Badge>
                </div>
                <OttMonthlyQuotaCard
                  quota={schoolQuota}
                  variant="super-admin"
                  onReset={() => void resetSchoolQuota()}
                  resetting={quotaResetting}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Plan</Label>
                    <Select
                      value={restrictions.plan}
                      onValueChange={(v) => setRestrictions((r) => (r ? { ...r, plan: v } : r))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PLANS.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Status</Label>
                    <Select
                      value={restrictions.status}
                      onValueChange={(v) => setRestrictions((r) => (r ? { ...r, status: v } : r))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <span className="text-sm text-slate-700">Downloads enabled</span>
                  <Switch
                    checked={!!restrictions.features?.downloads}
                    onCheckedChange={(c) =>
                      setRestrictions((r) =>
                        r ? { ...r, features: { ...r.features, downloads: c } } : r,
                      )
                    }
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <span className="text-sm text-slate-700">HD streaming (legacy)</span>
                  <Switch
                    checked={!!restrictions.features?.hdStreaming}
                    onCheckedChange={(c) =>
                      setRestrictions((r) =>
                        r ? { ...r, features: { ...r.features, hdStreaming: c } } : r,
                      )
                    }
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <div>
                    <span className="text-sm text-slate-700">Screen protection</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Mobile only. ON: blocks screenshots/recording on phone (Cast hidden). OFF: allows Cast / Smart View. Does not affect EXE.
                    </p>
                  </div>
                  <Switch
                    checked={restrictions.features?.screenProtection !== false}
                    onCheckedChange={(c) =>
                      setRestrictions((r) =>
                        r
                          ? {
                              ...r,
                              features: { ...r.features, screenProtection: c },
                              screenProtectionEnabled: c,
                            }
                          : r,
                      )
                    }
                  />
                </div>
                <p className="text-xs text-slate-500">
                  Hide/unhide lists only videos licensed for this school (assigned product + class).
                  OTT is in-app download only. Quota resets each calendar month.
                </p>
                {accessVideosLoading ? (
                  <p className="text-xs text-slate-500">Loading licensed OTT videos…</p>
                ) : accessVideosMessage && accessVideos.length === 0 ? (
                  <p className="text-xs text-amber-700">{accessVideosMessage}</p>
                ) : null}
                <div className="space-y-1">
                  <Label>Per-user monthly download quota (GB)</Label>
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={restrictions.limits?.schoolMonthlyDownloadGB ?? 10}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setRestrictions((r) =>
                        r
                          ? {
                              ...r,
                              limits: {
                                ...r.limits,
                                schoolMonthlyDownloadGB: Number.isFinite(v) ? v : 0,
                                defaultStudentMonthlyDownloadGB: 0,
                              },
                            }
                          : r,
                      );
                    }}
                  />
                  <p className="text-xs text-slate-500">
                    Each student, teacher, and admin gets this many GB per month. Resets each calendar
                    month.
                  </p>
                </div>
                <OttDeliverySettings restrictions={restrictions} onChange={setRestrictions} />

                <OttSchoolAccessEditor
                  restrictions={restrictions}
                  videos={accessVideos}
                  onChange={setRestrictions}
                />

                <Button
                  type="button"
                  onClick={saveRestrictions}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Save restrictions
                </Button>
              </>
            ) : (
              <p className="text-sm text-slate-500">Select a school to configure OTT limits.</p>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {studioTab === "catalog" && (
      <div className="viswam-ott-admin-catalog">
        <div className="h-1 bg-gradient-to-r from-[var(--brand-navy)] via-[var(--brand-emerald)] to-[var(--brand-gold)]" />
        <CardHeader className="viswam-ott-admin-catalog-header space-y-3">
          <CardTitle className="text-base font-bold flex items-center justify-center gap-2">
            OTT catalog ({filteredVideos.length}
            {filteredVideos.length !== videos.length ? ` of ${videos.length}` : ""})
          </CardTitle>
          <p className="text-center text-xs text-[var(--ott-cinema-muted)]">
            Videos appear in catalog sequence order (#1, #2, …) — same as mobile OTT browse.
          </p>
          {catalogTotalBytes > 0 ? (
            <p className="text-sm font-semibold text-[var(--ott-cinema-text)] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[var(--brand-gold)]" />
              Total storage: {formatFileSize(catalogTotalBytes)}
            </p>
          ) : null}
          {videos.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-[240px]">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search title, subject, class…"
                  className="h-9 pl-9"
                />
              </div>
              <Filter className="h-4 w-4 text-slate-400" />
              <div className="flex rounded-lg border border-slate-200 overflow-hidden h-9">
                <Button
                  type="button"
                  variant={catalogView === "grid" ? "default" : "ghost"}
                  size="icon"
                  className={cn(
                    "h-9 w-9 rounded-none",
                    catalogView === "grid" && "bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]",
                  )}
                  onClick={() => setCatalogView("grid")}
                  aria-label="Grid view"
                >
                  <Grid3X3 className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant={catalogView === "list" ? "default" : "ghost"}
                  size="icon"
                  className={cn(
                    "h-9 w-9 rounded-none",
                    catalogView === "list" && "bg-[var(--brand-navy)] hover:bg-[var(--brand-navy-hover)]",
                  )}
                  onClick={() => setCatalogView("list")}
                  aria-label="List view"
                >
                  <LayoutList className="h-4 w-4" />
                </Button>
              </div>
              {viewingAbacusCatalog ? (
                <Select value={abacusCategoryFilter} onValueChange={setAbacusCategoryFilter}>
                  <SelectTrigger className="w-[160px] h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {abacusCategoryOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
              <Select value={catalogClassFilter} onValueChange={setCatalogClassFilter}>
                <SelectTrigger className="w-[130px] h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {catalogSlotPlural}</SelectItem>
                  {videoClassNumbers.map((c) => (
                    <SelectItem key={c} value={c}>
                      {catalogProductFilter !== "all"
                        ? `${catalogSlotWord} ${c}`
                        : `Class ${c}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              )}
              <Select value={catalogProductFilter} onValueChange={setCatalogProductFilter}>
                <SelectTrigger className="w-[160px] h-9">
                  <SelectValue placeholder="Product" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All products</SelectItem>
                  {catalogProductOptions.map((p) => (
                    <SelectItem key={p.code} value={p.code}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {viewingAbacusCatalog ? (
                <Select value={abacusLevelFilter} onValueChange={setAbacusLevelFilter}>
                  <SelectTrigger className="w-[140px] h-9">
                    <SelectValue placeholder="Level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All levels</SelectItem>
                    {abacusLevelOptions.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
              <Select value={catalogSubjectFilter} onValueChange={setCatalogSubjectFilter}>
                <SelectTrigger className="w-[140px] h-9">
                  <SelectValue placeholder="Subject" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {catalogTagPlural}</SelectItem>
                  {catalogSubjectNames.map((n) => (
                    <SelectItem key={n} value={n}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-[var(--brand-emerald-strong)]" />
          ) : videos.length === 0 && studioError ? (
            <LoadError message={studioError} onRetry={() => void loadVideosAndSchools()} />
          ) : videos.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">No OTT videos yet.</p>
          ) : filteredVideos.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">No videos match these filters.</p>
          ) : catalogView === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredVideos.map((v, index) => {
                const section = viewingAbacusCatalog
                  ? resolveAbacusVideoSlot(v, abacusCatalog)
                  : null;
                const previous =
                  index > 0 && viewingAbacusCatalog
                    ? resolveAbacusVideoSlot(filteredVideos[index - 1], abacusCatalog)
                    : null;
                const showCategory = Boolean(section && (!previous || previous.category !== section.category));
                const showLevel = Boolean(
                  section &&
                    (!previous || previous.category !== section.category || previous.level !== section.level),
                );
                const showChapter =
                  !viewingAbacusCatalog && videoCatalogShowsChapterHeader(filteredVideos, index);
                return (
                <Fragment key={v._id}>
                  {showChapter ? (
                    <h3 className="col-span-full pt-2 text-sm font-bold uppercase tracking-wide text-[var(--brand-navy)]">
                      {videoCatalogChapterLabel(v.chapter)}
                    </h3>
                  ) : null}
                  {showCategory && section ? (
                    <h3 className="col-span-full pt-2 text-sm font-bold uppercase tracking-wide text-[var(--brand-navy)]">
                      {section.category}
                    </h3>
                  ) : null}
                  {showLevel && section ? (
                    <h4 className="col-span-full text-sm font-semibold text-emerald-800">{section.level}</h4>
                  ) : null}
                <OttCatalogCard
                  row={v}
                  products={products}
                  placeLabel={
                    isAbacusProductRef(v.productCode)
                      ? abacusVideoSlotLabel(v, abacusCatalog)
                      : undefined
                  }
                  order={
                    typeof v.catalogOrder === "number" && v.catalogOrder > 0
                      ? v.catalogOrder
                      : index + 1
                  }
                  onWatch={() => void openPreview(v)}
                  onEdit={() =>
                    setEditingVideo({
                      id: v._id,
                      title: v.title,
                      chapter: v.chapter || "",
                      schedule: publishScheduleToForm(v.publishSchedule),
                    })
                  }
                  onDelete={async () => {
                    if (!(await deleteOttVideo(v))) return;
                    setReplaceOrderContentId(v._id);
                    if (previewVideo?._id === v._id) closePreview();
                    loadVideosAndSchools();
                  }}
                />
                </Fragment>
                );
              })}
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredVideos.map((v, index) => {
                const section = viewingAbacusCatalog
                  ? resolveAbacusVideoSlot(v, abacusCatalog)
                  : null;
                const previous =
                  index > 0 && viewingAbacusCatalog
                    ? resolveAbacusVideoSlot(filteredVideos[index - 1], abacusCatalog)
                    : null;
                const showCategory = Boolean(section && (!previous || previous.category !== section.category));
                const showLevel = Boolean(
                  section &&
                    (!previous || previous.category !== section.category || previous.level !== section.level),
                );
                const showChapter =
                  !viewingAbacusCatalog && videoCatalogShowsChapterHeader(filteredVideos, index);
                return (
                <Fragment key={v._id}>
                  {showChapter ? (
                    <li className="pt-2 text-sm font-bold uppercase tracking-wide text-[var(--brand-navy)] list-none">
                      {videoCatalogChapterLabel(v.chapter)}
                    </li>
                  ) : null}
                  {showCategory && section ? (
                    <li className="pt-2 text-sm font-bold uppercase tracking-wide text-[var(--brand-navy)] list-none">
                      {section.category}
                    </li>
                  ) : null}
                  {showLevel && section ? (
                    <li className="text-sm font-semibold text-emerald-800 list-none">{section.level}</li>
                  ) : null}
                <li
                  key={v._id}
                  className={cn(
                    "rounded-xl border border-slate-200 bg-white overflow-hidden",
                    "hover:border-[var(--brand-emerald)]/40 transition-colors",
                  )}
                >
                  <div className="flex flex-col sm:flex-row">
                    <button
                      type="button"
                      className="relative sm:w-56 shrink-0 aspect-video bg-slate-900 flex items-center justify-center group"
                      onClick={() => void openPreview(v)}
                    >
                      <Film className="h-10 w-10 text-slate-600" />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="rounded-full bg-[var(--brand-emerald)] p-3">
                          <Play className="h-6 w-6 text-white fill-white" />
                        </span>
                      </span>
                    </button>
                    <div className="flex-1 p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          {v.chapter?.trim() ? (
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-700 line-clamp-1">
                              {v.chapter.trim()}
                            </p>
                          ) : null}
                          <p className="font-semibold text-[var(--brand-navy)]">{v.title}</p>
                        </div>
                        {(v as { superAdminUsername?: string }).superAdminUsername ? (
                          <p className="text-xs text-emerald-700 w-full">
                            Uploaded by {(v as { superAdminUsername?: string }).superAdminUsername}
                          </p>
                        ) : null}
                        <div className="flex gap-1 shrink-0 flex-wrap justify-end">
                          {v.publishState ? (
                            <Badge
                              variant="outline"
                              className={publishStateBadgeClass(v.publishState.status)}
                            >
                              {publishStateLabel(v.publishState)}
                            </Badge>
                          ) : null}
                          {v.downloadUrl ? (
                            <Badge variant="outline" className="text-sky-800 border-sky-300">
                              Download ✓
                            </Badge>
                          ) : null}
                          {v.streamVideoId ? (
                            <Badge variant="outline" className="text-emerald-700 border-emerald-300">
                              Stream ✓
                            </Badge>
                          ) : null}
                          {!v.downloadUrl || !v.streamVideoId ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 border-sky-300 text-sky-800"
                              disabled={syncingId === v._id}
                              onClick={() => void syncOttToCloud(v)}
                            >
                              {syncingId === v._id ? (
                                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                              ) : (
                                <CloudUpload className="h-4 w-4 mr-1" />
                              )}
                              Sync
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8"
                            onClick={() =>
                              setEditingVideo({
                                id: v._id,
                                title: v.title,
                                chapter: v.chapter || "",
                                schedule: publishScheduleToForm(v.publishSchedule),
                              })
                            }
                          >
                            <Pencil className="h-4 w-4 mr-1" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="bg-[var(--brand-emerald)] hover:bg-[var(--brand-emerald-hover)] h-8"
                            onClick={() => void openPreview(v)}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            Watch
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={async () => {
                              if (!(await deleteOttVideo(v))) return;
                              setReplaceOrderContentId(v._id);
                              loadVideosAndSchools();
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge className="bg-[var(--brand-navy)] text-white">
                          {isAbacusProductRef(v.productCode)
                            ? abacusVideoSlotLabel(v, abacusCatalog)
                            : slotLabelForProduct(v.productCode, v.classNumber)}
                        </Badge>
                        {v.publishSchedule && v.publishSchedule.mode !== "immediate" ? (
                          <Badge variant="outline" className="text-xs max-w-full truncate">
                            {formatWeeklyScheduleSummary(v.publishSchedule)}
                          </Badge>
                        ) : null}
                        {isAbacusProductRef(v.productCode) ? null : (
                        <Badge
                          variant="outline"
                          className="border-[var(--brand-emerald)] text-[var(--brand-emerald-strong)]"
                        >
                          {extractPlainSubjectName(v.subject?.name || "—")}
                        </Badge>
                        )}
                        <Badge variant="secondary">{v.maxStreamQuality || "720p"}</Badge>
                        <Badge
                          className={cn(
                            "gap-1 font-semibold",
                            (v.size ?? 0) > 0
                              ? "bg-[var(--brand-gold)]/20 text-[var(--brand-navy)] border-amber-300"
                              : "bg-amber-50 text-amber-800",
                          )}
                        >
                          <HardDrive className="h-3 w-3" />
                          {formatFileSize(v.size ?? v.fileSizeBytes)}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </li>
                </Fragment>
                );
              })}
            </ul>
          )}
        </CardContent>
      </div>
      )}
      </div>

      <Dialog open={previewLoading} onOpenChange={() => {}}>
        <DialogContent className="sm:max-w-xs" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Preparing video preview</DialogTitle>
          <div className="flex flex-col items-center gap-3 py-4">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--brand-emerald-strong)]" />
            <p className="text-sm text-muted-foreground">Preparing video preview…</p>
          </div>
        </DialogContent>
      </Dialog>

      <EduOTTVideoPlayerDialog
        video={previewVideo}
        open={!!previewVideo}
        onOpenChange={(open) => !open && closePreview()}
        meta={
          previewVideo
            ? previewMeta(
                videos.find((x) => x._id === previewVideo._id) || {
                  _id: previewVideo._id || "",
                  title: previewVideo.title,
                  fileUrl: previewVideo.fileUrl || "",
                },
              )
            : undefined
        }
      />

      <OttStreamPlayerModal
        open={Boolean(streamPlayer)}
        title={streamPlayer?.title || "Video"}
        playbackUrl={streamPlayer?.playbackUrl || null}
        onClose={closePreview}
      />

      <Dialog
        open={!!editingVideo}
        onOpenChange={(open) => {
          if (!open && !savingTitle) setEditingVideo(null);
        }}
      >
        <DialogContent className="sm:max-w-md viswam-sa-light">
          <DialogHeader>
            <DialogTitle>Edit video</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="ott-video-chapter">Chapter name</Label>
              <Input
                id="ott-video-chapter"
                value={editingVideo?.chapter ?? ""}
                onChange={(e) =>
                  setEditingVideo((prev) => (prev ? { ...prev, chapter: e.target.value } : null))
                }
                placeholder="e.g. Chapter 1 — Introduction"
                disabled={savingTitle}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ott-video-title">Video title</Label>
            <Input
              id="ott-video-title"
              value={editingVideo?.title ?? ""}
              onChange={(e) =>
                setEditingVideo((prev) => (prev ? { ...prev, title: e.target.value } : null))
              }
              placeholder="Enter video title"
              disabled={savingTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveVideoTitle();
              }}
            />
            </div>
            {editingVideo ? (
              <OttPublishScheduleFields
                value={editingVideo.schedule}
                onChange={(schedule) =>
                  setEditingVideo((prev) => (prev ? { ...prev, schedule } : null))
                }
                disabled={savingTitle}
                compact
              />
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={savingTitle}
              onClick={() => setEditingVideo(null)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={savingTitle} onClick={() => void saveVideoTitle()}>
              {savingTitle ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OttCatalogCard({
  row,
  order,
  products,
  placeLabel,
  onWatch,
  onEdit,
  onDelete,
}: {
  row: OttRow;
  order: number;
  products: Product[];
  placeLabel?: string;
  onWatch: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const bytes = Number(row.size ?? row.fileSizeBytes) || 0;
  const sizeLabel = formatFileSize(bytes);
  const hasSize = bytes > 0;
  const slotLabel =
    placeLabel ||
    productStructureSlotLabel(
      products.find((p) => p.code === row.productCode),
      row.classNumber,
    );
  return (
    <article className="group overflow-hidden rounded-2xl border border-[var(--ott-cinema-border)] bg-[var(--ott-cinema-surface)] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--brand-gold)]/40 hover:shadow-xl">
      <button
        type="button"
        className="relative w-full aspect-video bg-gradient-to-br from-[var(--brand-navy)] via-slate-800 to-teal-900 flex items-center justify-center"
        onClick={onWatch}
      >
        <Film className="h-14 w-14 text-white/25" />
        <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-90 transition-opacity group-hover:bg-black/40">
          <span className="rounded-full bg-[var(--brand-emerald)] p-4 shadow-xl ring-4 ring-[var(--brand-gold)]/40">
            <Play className="h-8 w-8 fill-white text-white" />
          </span>
        </span>
        <div className="absolute top-2 left-2 flex flex-wrap gap-1">
          <Badge className="bg-black/75 text-white border-0 shadow">#{order}</Badge>
          <Badge className="bg-black/75 text-white border-0 shadow">{slotLabel}</Badge>
          <Badge className="bg-[var(--brand-gold)]/95 text-[var(--brand-navy)] border-0 shadow">
            {row.maxStreamQuality || "720p"}
          </Badge>
          {row.publishState ? (
            <Badge className={cn("border-0 shadow", publishStateBadgeClass(row.publishState.status))}>
              {publishStateLabel(row.publishState)}
            </Badge>
          ) : null}
        </div>
        <div
          className={cn(
            "absolute bottom-2 right-2 rounded-lg px-2.5 py-1.5 shadow-lg border",
            hasSize
              ? "bg-[var(--brand-gold)] text-[var(--brand-navy)] border-amber-300"
              : "bg-black/85 text-white border-white/20",
          )}
        >
          <p className="text-[10px] font-semibold uppercase leading-none opacity-80">Size</p>
          <p className="text-sm font-bold leading-tight">{sizeLabel}</p>
        </div>
      </button>
      <div className="space-y-3 p-4">
        {row.chapter?.trim() ? (
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--brand-gold)] line-clamp-1">
            {row.chapter.trim()}
          </p>
        ) : null}
        <h3 className="font-bold leading-snug text-[var(--ott-cinema-text)] line-clamp-2 min-h-[2.75rem]">
          {row.title}
        </h3>
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5",
            hasSize
              ? "border-[var(--ott-cinema-border)] bg-black/20"
              : "border-amber-500/30 bg-amber-500/10",
          )}
        >
          <span className="flex items-center gap-2 text-sm font-medium text-[var(--ott-cinema-muted)]">
            <HardDrive className="h-4 w-4 text-[var(--brand-gold)]" />
            File size
          </span>
          <span
            className={cn(
              "text-base font-bold tabular-nums",
              hasSize ? "text-[var(--ott-cinema-text)]" : "text-amber-300",
            )}
          >
            {sizeLabel}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {placeLabel ? null : (
          <Badge variant="outline" className="border-emerald-200 text-[var(--brand-emerald-strong)]">
            {extractPlainSubjectName(row.subject?.name || "Product")}
          </Badge>
          )}
          <Badge variant="secondary">{row.maxStreamQuality || "720p"}</Badge>
        </div>
        <p className="text-[11px] text-slate-500 flex items-center gap-1">
          <Lock className="h-3 w-3" />
          {row.publishSchedule && row.publishSchedule.mode !== "immediate"
            ? formatWeeklyScheduleSummary(row.publishSchedule)
            : "Stream only — students cannot download"}
        </p>
        <div className="flex gap-2 pt-1">
          <Button
            type="button"
            className="flex-1 bg-[var(--brand-emerald)] hover:bg-[var(--brand-emerald-hover)] shadow-sm"
            onClick={onWatch}
          >
            <Eye className="mr-2 h-4 w-4" />
            Preview
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onEdit}
            title="Edit video name"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="icon"
            onClick={onDelete}
            title="Remove from catalog"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </article>
  );
}
