import { loadErrorMessage } from "@/lib/http-error";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HardDrive, CloudUpload, Pencil, PlayCircle, ShieldCheck, Trash2, CheckCircle2 } from "lucide-react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";
import {
  SaButton,
  SaCatalogRow,
  SaChipRow,
  SaField,
  SaFilterDropdown,
  SaPanel,
  SaSectionTitle,
  SaSegmentTabs,
} from "./ui";
import {
  deleteChannelContent,
  fetchChannelContent,
  hasOttCatalogPlayableSource,
  provisionOttCatalogVideo,
  updateChannelContentTitle,
  type CatalogRow,
} from "@/lib/super-admin/content-catalog";
import {
  interpretOttProvisionOnCreate,
  interpretOttProvisionSync,
  ottDeliverySubtitle,
  ottUploadBannerFromOutcome,
  type OttUploadBanner,
} from "@/lib/ott-provision";
import {
  fetchProductCurriculum,
  fetchProducts,
  ensureAbacusOttSubjectId,
  getProductClassNumbers,
  isLevelBasedProduct,
  provisionProductCurriculum,
  type Product,
} from "@/lib/products";
import { API_BASE_URL } from "@/lib/api-config";
import { fetchPathTopicFolders, type PathTopicFolder } from "@/lib/super-admin/path-topic-folders";
import { OttPublishScheduleFields } from "@/components/super-admin/OttPublishScheduleFields";
import {
  buildPublishSchedulePayload,
  DEFAULT_OTT_PUBLISH_FORM,
  validatePublishScheduleForm,
  type OttPublishScheduleForm,
} from "@/lib/ott-publish-schedule";
import {
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from "@/lib/catalog-order";
import { formatFileSize } from "@/lib/format-bytes";
import { uploadOttVideoFile } from "@/lib/ott/upload-video-file";
import { useToast } from "@/hooks/use-toast";
import { EduOTTVideoPlayerDialog } from "@/components/eduott/EduOTTVideoPlayerDialog";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import { useOttCatalogPreview } from "@/hooks/useOttCatalogPreview";
import {
  buildSubjectCurriculumSlots,
  dedupeChipItems,
} from "@/lib/super-admin/subject-slots";
import {
  abacusOttSelectionLabel,
  buildAbacusCategoryChips,
  buildAbacusLevelChips,
  isAbacusOttProduct,
  loadAbacusOttCatalog,
  resolveAbacusOttSubjectId,
  sortAbacusOttClassNumbers,
  ABACUS_OTT_CURRICULUM_CLASS,
} from "@/lib/super-admin/abacus-ott-slots";
import type { AbacusCategory } from "@/lib/abacus-api";
import { abacusVideoSlotLabel, groupAbacusVideos } from "@/lib/abacus-video-groups";
import {
  catalogItemMatchesSubjectFilter,
  classFilterValuesMatch,
  extractPlainSubjectName,
  resolveCatalogSubjectName,
  uniqueCatalogSubjectFilterLabels,
} from "@/lib/subject-names";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const OttSchoolAccessPanel = lazy(
  () => import("@/components/super-admin/OttSchoolAccessPanel"),
);

const QUALITY_OPTIONS = ["480p", "720p", "1080p"];

type OttStudioTab = "upload" | "restrictions" | "catalog";
function authHeaders(): HeadersInit {
  return {
    Authorization: `Bearer ${localStorage.getItem("authToken") || ""}`,
    "Content-Type": "application/json",
  };
}

/** Desktop (.exe) OTT Studio — upload, school restrictions, and catalog (parity with mobile APK). */
const NEW_CHAPTER = "__new__";

export default function SuperAdminOttStudioMobile({ onBack }: { onBack?: () => void }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<OttStudioTab>("upload");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [msg, setMsg] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState("");
  const [videos, setVideos] = useState<CatalogRow[]>([]);
  const [classes, setClasses] = useState<{ classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);

  const [classNum, setClassNum] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [abacusCategory, setAbacusCategory] = useState("");
  const [abacusLevel, setAbacusLevel] = useState("");
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [chapter, setChapter] = useState("");
  // Chapters (Paths folders) of the selected program; students see one folder per chapter.
  const [chapterFolders, setChapterFolders] = useState<PathTopicFolder[]>([]);
  const [chapterFolderId, setChapterFolderId] = useState(NEW_CHAPTER);
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [maxStreamQuality, setMaxStreamQuality] = useState("720p");
  const [schedule, setSchedule] = useState<OttPublishScheduleForm>({ ...DEFAULT_OTT_PUBLISH_FORM });
  const [catalogClassFilter, setCatalogClassFilter] = useState("all");
  const [catalogSubjectFilter, setCatalogSubjectFilter] = useState("all");
  const {
    previewVideo,
    streamPlayer,
    previewLoading,
    openPreview,
    closePreview,
  } = useOttCatalogPreview();
  const [renameTarget, setRenameTarget] = useState<CatalogRow | null>(null);
  const [renameChapter, setRenameChapter] = useState("");
  const [renameTitle, setRenameTitle] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [lastAddedBanner, setLastAddedBanner] = useState<{
    meta: { productName: string; subject: string; sizeLabel: string };
    banner: OttUploadBanner;
  } | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode) ?? null,
    [products, productCode],
  );

  const isAbacusProduct = useMemo(
    () => isAbacusOttProduct(productCode, selectedProduct?.name),
    [productCode, selectedProduct?.name],
  );
  const pickedChapter = isAbacusProduct ? null : chapterFolders.find((f) => f._id === chapterFolderId) ?? null;

  const levelBased = useMemo(
    () => isLevelBasedProduct(selectedProduct) && !isAbacusProduct,
    [selectedProduct, isAbacusProduct],
  );

  const slotWord = levelBased ? "Level" : "Class";
  const slotWordPlural = levelBased ? "levels" : "classes";
  const tagWord = isAbacusProduct ? "Category" : levelBased ? "Category" : "Subject";
  const formatSlotLabel = (classNumber: string) =>
    levelBased ? `Level ${classNumber}` : `Class ${classNumber}`;

  const refreshVideos = useCallback(async () => {
    setVideos((await fetchChannelContent("ott")).rows);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg("");
    try {
      const prods = await fetchProducts({ strict: true });
      setProducts(prods);
      setProductCode((prev) => prev || prods[0]?.code || "");
      await refreshVideos();
    } catch (err) {
      setMsg(loadErrorMessage(err, "the OTT studio"));
    } finally {
      setLoading(false);
    }
  }, [refreshVideos]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isAbacusProduct) {
      setAbacusCatalog([]);
      setAbacusCategory("");
      setAbacusLevel("");
      return;
    }
    let cancelled = false;
    void loadAbacusOttCatalog().then((catalog) => {
      if (!cancelled) setAbacusCatalog(catalog);
    });
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, productCode]);

  useEffect(() => {
    setChapterFolders([]);
    setChapterFolderId(NEW_CHAPTER);
    if (!productCode || isAbacusProduct) return;
    let cancelled = false;
    fetchPathTopicFolders(productCode)
      .then((rows) => {
        if (cancelled) return;
        const active = rows
          .filter((f) => f.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
        setChapterFolders(active);
        if (active.length) setChapterFolderId(active[0]._id);
      })
      .catch(() => {
        /* no list: the Chapter name box below still works */
      });
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, productCode]);

  useEffect(() => {
    if (!productCode || !selectedProduct) return;
    let cancelled = false;
    const sync = async () => {
      let classNums = getProductClassNumbers(selectedProduct);
      const abacus = isAbacusOttProduct(productCode, selectedProduct.name);
      if (abacus) {
        classNums = sortAbacusOttClassNumbers([
          ABACUS_OTT_CURRICULUM_CLASS,
          ...classNums,
        ]);
      }
      // Abacus: avoid full provision on open — production API can deactivate level rows.
      if (!abacus && classNums.length) {
        await provisionProductCurriculum(productCode, { classNumbers: classNums });
      }
      const data = await fetchProductCurriculum(productCode);
      if (cancelled || !data) return;
      setClasses(data.classes.map((c) => ({ classNumber: c.classNumber })));
      setSubjects(data.subjects);
    };
    void sync();
    return () => {
      cancelled = true;
    };
  }, [productCode, selectedProduct]);

  useEffect(() => {
    if (!isAbacusProduct || !abacusCategory || !abacusLevel || !productCode) return;
    let cancelled = false;
    void (async () => {
      const linked = await ensureAbacusOttSubjectId(
        productCode,
        abacusLevel,
        ABACUS_OTT_CURRICULUM_CLASS,
        abacusCategory,
      );
      if (cancelled) return;
      if (linked.ok && linked.subjectId) {
        setSubjectId(linked.subjectId);
        const data = await fetchProductCurriculum(productCode);
        if (!cancelled && data) setSubjects(data.subjects);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, abacusCategory, abacusLevel, productCode]);

  const classChips = useMemo(
    () =>
      dedupeChipItems(
        classes.map((c) => ({
          id: c.classNumber,
          label: formatSlotLabel(c.classNumber),
          key: `cls-${c.classNumber}`,
        })),
      ).sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10)),
    [classes, levelBased],
  );

  const chipSubjects = useMemo(
    () =>
      isAbacusProduct
        ? []
        : dedupeChipItems(
            buildSubjectCurriculumSlots(selectedProduct ?? null, classNum, subjects)
              .filter((s) => s.provisioned && s.subjectId)
              .map((s) => ({ id: s.subjectId!, label: s.name, key: s.key })),
          ).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })),
    [isAbacusProduct, selectedProduct, classNum, subjects],
  );

  const abacusCategoryChips = useMemo(
    () => (isAbacusProduct ? buildAbacusCategoryChips(abacusCatalog) : []),
    [isAbacusProduct, abacusCatalog],
  );

  const abacusLevelChips = useMemo(
    () =>
      isAbacusProduct && abacusCategory
        ? buildAbacusLevelChips(abacusCatalog, abacusCategory)
        : [],
    [isAbacusProduct, abacusCatalog, abacusCategory],
  );

  const resolvedAbacusSubjectId = useMemo(
    () =>
      isAbacusProduct && abacusLevel
        ? resolveAbacusOttSubjectId(subjects, abacusLevel, ABACUS_OTT_CURRICULUM_CLASS, abacusCategory)
        : "",
    [isAbacusProduct, subjects, abacusLevel],
  );

  const abacusSaveClassNum = ABACUS_OTT_CURRICULUM_CLASS;

  useEffect(() => {
    if (!isAbacusProduct) {
      if (!classChips.length) {
        setClassNum("");
        return;
      }
      if (!classNum || !classChips.some((c) => c.id === classNum)) {
        setClassNum(classChips[0].id);
      }
    }
  }, [isAbacusProduct, classChips, classNum]);

  useEffect(() => {
    if (isAbacusProduct) return;
    if (!classNum) return;
    setSubjectId("");
  }, [isAbacusProduct, classNum, productCode]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    if (!abacusCategoryChips.length) {
      setAbacusCategory("");
      return;
    }
    if (!abacusCategory || !abacusCategoryChips.some((c) => c.id === abacusCategory)) {
      setAbacusCategory(abacusCategoryChips[0].id);
    }
  }, [isAbacusProduct, abacusCategoryChips, abacusCategory]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    setAbacusLevel("");
  }, [isAbacusProduct, abacusCategory]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    if (!abacusLevelChips.length) {
      setAbacusLevel("");
      return;
    }
    if (!abacusLevel || !abacusLevelChips.some((l) => l.id === abacusLevel)) {
      setAbacusLevel(abacusLevelChips[0].id);
    }
  }, [isAbacusProduct, abacusLevelChips, abacusLevel]);

  useEffect(() => {
    if (isAbacusProduct) {
      setSubjectId(resolvedAbacusSubjectId);
      return;
    }
    if (!classNum || !chipSubjects.length) return;
    if (!chipSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(chipSubjects[0]?.id || "");
    }
  }, [isAbacusProduct, resolvedAbacusSubjectId, classNum, chipSubjects, subjectId]);

  useEffect(() => {
    setCatalogSubjectFilter("all");
  }, [catalogClassFilter, productCode]);

  const filtered = useMemo(() => {
    const rows = videos.filter((v) => {
      if (productCode && String(v.productCode) !== productCode) return false;
      if (
        catalogClassFilter !== "all" &&
        !classFilterValuesMatch(String(v.classNumber || ""), catalogClassFilter)
      ) {
        return false;
      }
      if (!catalogItemMatchesSubjectFilter(v, catalogSubjectFilter)) return false;
      return true;
    });
    return isAbacusProduct ? rows : sortVideosByChapter(rows);
  }, [videos, productCode, catalogClassFilter, catalogSubjectFilter, isAbacusProduct]);

  const catalogClassChips = useMemo(() => {
    const nums = new Set<string>();
    videos.forEach((v) => {
      if (productCode && String(v.productCode) !== productCode) return;
      if (v.classNumber != null && v.classNumber !== "") nums.add(String(v.classNumber));
    });
    return [
      { id: "all", label: `All ${slotWordPlural}` },
      ...Array.from(nums)
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        .map((c) => ({ id: c, label: formatSlotLabel(c) })),
    ];
  }, [videos, productCode, slotWordPlural, levelBased]);

  const catalogSubjectChips = useMemo(() => {
    const rawNames: string[] = [];
    videos.forEach((v) => {
      if (productCode && String(v.productCode) !== productCode) return;
      if (
        catalogClassFilter !== "all" &&
        !classFilterValuesMatch(String(v.classNumber || ""), catalogClassFilter)
      ) {
        return;
      }
      const plain = extractPlainSubjectName(resolveCatalogSubjectName(v));
      if (plain) rawNames.push(plain);
    });
    return [
      { id: "all", label: levelBased ? "All categories" : "All subjects" },
      ...uniqueCatalogSubjectFilterLabels(rawNames).map((n) => ({ id: n, label: n })),
    ];
  }, [videos, productCode, catalogClassFilter, levelBased]);


  const isErrorMsg = (text: string) =>
    /fail|required|upload video and fill|not deleted|could not/i.test(text);

  const isSuccessMsg = (text: string) =>
    /added to ott catalog|video uploaded|ready to publish|cloud streaming setup continues|is saved/i.test(
      text,
    );

  const onVideoFilePicked = (file: File | null) => {
    setSelectedFile(file);
    setFileUrl("");
    setFileSize(0);
    setUploadPct(0);
    setLastAddedBanner(null);
    if (file) {
      setMsg(`Selected: ${file.name} · ${formatFileSize(file.size)}`);
    } else {
      setMsg("");
    }
  };

  const uploadSelectedVideo = async () => {
    if (!selectedFile) return;
    setSaving(true);
    setMsg(`Uploading video… 0%`);
    setUploadPct(0);
    const result = await uploadOttVideoFile(selectedFile, {
      onProgress: setUploadPct,
    });
    setSaving(false);
    if (result.ok) {
      setFileUrl(result.fileUrl);
      setFileSize(result.fileSizeBytes);
      setMsg(
        `Uploaded: ${selectedFile.name} · ${formatFileSize(result.fileSizeBytes)} — tap Save to OTT catalog`,
      );
    } else {
      setMsg(result.message);
      toast({
        title: "Upload failed",
        description: result.message,
        variant: "destructive",
      });
    }
  };

  const saveVideo = async () => {
    const saveClassNum = isAbacusProduct ? abacusSaveClassNum : classNum;
    if (!productCode || !saveClassNum || !title.trim() || !fileUrl) {
      setMsg(isAbacusProduct ? "Upload video and fill title" : "Upload video and fill title and class");
      return;
    }
    if (isAbacusProduct) {
      if (!abacusCategory || !abacusLevel) {
        setMsg("Select Abacus category and level");
        return;
      }
    } else if (!subjectId) {
      setMsg("Upload video and fill title, class, subject");
      return;
    }

    let saveSubjectId = subjectId;
    if (isAbacusProduct && abacusLevel) {
      if (!saveSubjectId) {
        setSaving(true);
        setMsg(`Linking ${abacusOttSelectionLabel(abacusCategory, abacusLevel)}…`);
        const linked = await ensureAbacusOttSubjectId(
          productCode,
          abacusLevel,
          saveClassNum,
          abacusCategory,
        );
        if (!linked.ok || !linked.subjectId) {
          setSaving(false);
          setMsg(
            linked.message ||
              `Curriculum not linked for ${abacusOttSelectionLabel(abacusCategory, abacusLevel)}`,
          );
          return;
        }
        saveSubjectId = linked.subjectId;
        setSubjectId(linked.subjectId);
        const data = await fetchProductCurriculum(productCode);
        if (data) setSubjects(data.subjects);
      }
    } else if (!saveSubjectId) {
      setMsg("Upload video and fill title, class, subject");
      return;
    }

    const scheduleError = validatePublishScheduleForm(schedule);
    if (scheduleError) {
      setMsg(scheduleError);
      toast({ title: "Invalid schedule", description: scheduleError, variant: "destructive" });
      return;
    }
    setSaving(true);
    const res = await fetch(`${API_BASE_URL}/api/super-admin/curriculum/channel-content`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        contentChannel: "ott",
        productCode,
        subjectId: saveSubjectId,
        classNumber: saveClassNum,
        abacusCategory: isAbacusProduct ? abacusCategory : "",
        abacusLevel: isAbacusProduct ? abacusLevel : "",
        chapter: pickedChapter ? pickedChapter.name : chapter.trim(),
        ...(pickedChapter ? { pathTopicFolderId: pickedChapter._id } : {}),
        title: title.trim(),
        fileUrl,
        size: fileSize,
        maxStreamQuality,
        publishSchedule: buildPublishSchedulePayload(schedule),
      }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (res.ok) {
      const addedTitle = title.trim();
      const outcome = interpretOttProvisionOnCreate(
        json.provision as import("@/lib/ott-provision").OttProvisionPayload | undefined,
        addedTitle,
      );
      const subjectLabel = isAbacusProduct
        ? abacusOttSelectionLabel(abacusCategory, abacusLevel)
        : subjects.find((s) => s._id === subjectId)?.name ||
          chipSubjects.find((s) => s.id === subjectId)?.label ||
          "Subject";
      const productName = selectedProduct?.name || productCode || "Product";
      const sizeLabel = fileSize ? formatFileSize(fileSize) : "";
      const banner = ottUploadBannerFromOutcome(outcome, {
        videoTitle: addedTitle,
        classNumber: classNum,
        productName,
        subject: subjectLabel,
        sizeLabel,
      });
      setLastAddedBanner({
        meta: { productName, subject: subjectLabel, sizeLabel },
        banner,
      });
      setChapter("");
      setTitle("");
      setSchedule({ ...DEFAULT_OTT_PUBLISH_FORM });
      setSelectedFile(null);
      setFileUrl("");
      setFileSize(0);
      if (fileRef.current) fileRef.current.value = "";
      await refreshVideos();
      setMsg(banner.body);
      if (outcome.kind === "pending") {
        toast({
          title: outcome.title,
          description: outcome.description,
          variant: "destructive",
        });
      }
      if (outcome.kind === "processing") {
        window.setTimeout(() => void refreshVideos(), 8000);
        window.setTimeout(() => void refreshVideos(), 20000);
      }
    } else {
      setMsg(json.message || "Save failed");
    }
  };

  const rename = async (row: CatalogRow) => {
    setRenameTarget(row);
    setRenameChapter(String(row.chapter || "").trim());
    setRenameTitle(row.title || "");
  };

  const submitRename = async () => {
    if (!renameTarget) return;
    const next = renameTitle.trim();
    if (!next) {
      toast({ title: "Title required", variant: "destructive" });
      return;
    }
    setRenaming(true);
    const res = await updateChannelContentTitle(renameTarget._id, next, renameChapter.trim());
    setRenaming(false);
    if (res.ok) {
      setRenameTarget(null);
      setRenameChapter("");
      setRenameTitle("");
      toast({ title: "Video renamed" });
      void refreshVideos();
    } else {
      toast({ title: "Could not rename", description: res.message || "Save failed", variant: "destructive" });
    }
  };

  const syncOttToCloud = async (row: CatalogRow) => {
    setSyncingId(row._id);
    try {
      const res = await provisionOttCatalogVideo(row._id);
      const outcome = interpretOttProvisionSync(res.provision);
      toast({
        title: res.ok ? outcome.title : "Could not publish video",
        description: res.ok ? outcome.description : res.message || outcome.description,
        variant: res.ok && outcome.ok ? "default" : "destructive",
      });
      if (res.ok) await refreshVideos();
    } finally {
      setSyncingId(null);
    }
  };

  const remove = async (row: CatalogRow) => {
    if (!window.confirm(`Delete "${row.title}" permanently?\n\nThe video, its Bunny Stream copy and the uploaded file are removed. This can't be undone.`)) return;
    const res = await deleteChannelContent(row._id);
    if (!res.ok) {
      setMsg(res.message || "Video not deleted. Please try again.");
      return;
    }
    if (previewVideo?._id === row._id) closePreview();
    void refreshVideos();
  };

  const previewRow = previewVideo ? videos.find((x) => x._id === previewVideo._id) : null;

  const previewDialog = (
    <>
      <Dialog open={previewLoading} onOpenChange={() => {}}>
        <DialogContent className="sm:max-w-xs" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Preparing video preview</DialogTitle>
          <div className="flex flex-col items-center gap-3 py-4">
            <p className="text-sm text-muted-foreground">Preparing video preview…</p>
          </div>
        </DialogContent>
      </Dialog>
      <EduOTTVideoPlayerDialog
        video={previewVideo}
        open={Boolean(previewVideo)}
        onOpenChange={(open) => {
          if (!open) closePreview();
        }}
        meta={
          previewRow
            ? {
                fileSizeBytes: Number(previewRow.size) || 0,
                classNumber:
                  previewRow.classNumber != null ? String(previewRow.classNumber) : undefined,
                maxStreamQuality: previewRow.maxStreamQuality,
                productCode: previewRow.productCode,
              }
            : undefined
        }
      />
      <OttStreamPlayerModal
        open={Boolean(streamPlayer)}
        title={streamPlayer?.title || "Video"}
        playbackUrl={streamPlayer?.playbackUrl || null}
        onClose={closePreview}
      />
    </>
  );

  const productFilter = products.length ? (
    <>
      <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
        Program filter
      </div>
      <SaChipRow
        items={products.map((p) => ({ id: p.code, label: p.name }))}
        selected={productCode}
        onSelect={(code) => {
          // Re-tapping the current program must not clear its lists: they reload only when the program changes.
          if (code === productCode) return;
          setProductCode(code);
          // Drop the old program's lists now; otherwise Class/Subject show (and save) them until the new ones load.
          setClasses([]);
          setSubjects([]);
          setClassNum("");
          setSubjectId("");
          setAbacusCategory("");
          setAbacusLevel("");
          setCatalogClassFilter("all");
          setCatalogSubjectFilter("all");
        }}
      />
    </>
  ) : null;

  return (
    <>
      <SuperAdminPageShell
        title="Viswam OTT Studio"
        subtitle="Upload videos, set school restrictions, and manage the catalog"
        badge="OTT"
        onBack={onBack}
        showBack={Boolean(onBack)}
      >
        <SaSegmentTabs
          tabs={[
            { id: "upload", label: "Upload" },
            { id: "restrictions", label: "School access", icon: ShieldCheck },
            { id: "catalog", label: "Catalog" },
          ]}
          active={tab}
          onChange={setTab}
        />

        {tab !== "restrictions" && msg ? (
          <p
            className="mb-3 rounded-xl px-3 py-2 text-sm"
            style={{
              background: isErrorMsg(msg)
                ? "rgba(192,57,43,0.1)"
                : isSuccessMsg(msg)
                  ? "rgba(30,123,82,0.12)"
                  : "var(--m-accent-muted)",
              color: isErrorMsg(msg) ? "#C0392B" : isSuccessMsg(msg) ? "#1E7B52" : "var(--m-accent)",
            }}
          >
            {msg}
          </p>
        ) : null}

        {tab === "upload" ? (
          <>
            {productFilter}
            <SaPanel title="Upload OTT video" subtitle="Uploaded files only (not YouTube)">
              {!isAbacusProduct && classChips.length ? (
                <SaFilterDropdown
                  label={slotWord}
                  value={classNum}
                  options={classChips.map((c) => ({ value: c.id, label: c.label }))}
                  onChange={setClassNum}
                />
              ) : null}
              {isAbacusProduct && abacusCategoryChips.length ? (
                <SaFilterDropdown
                  label="Category"
                  value={abacusCategory}
                  options={abacusCategoryChips.map((c) => ({ value: c.id, label: c.label }))}
                  onChange={setAbacusCategory}
                />
              ) : null}
              {isAbacusProduct && abacusLevelChips.length ? (
                <SaFilterDropdown
                  label="Level"
                  value={abacusLevel}
                  options={abacusLevelChips.map((l) => ({ value: l.id, label: l.label }))}
                  onChange={setAbacusLevel}
                />
              ) : null}
              {!isAbacusProduct && chipSubjects.length ? (
                <SaFilterDropdown
                  label={tagWord}
                  value={subjectId}
                  options={chipSubjects.map((s) => ({ value: s.id, label: s.label }))}
                  onChange={setSubjectId}
                />
              ) : null}
              {isAbacusProduct && abacusLevel && !resolvedAbacusSubjectId ? (
                <p className="mb-2 text-xs" style={{ color: "#B7791F" }}>
                  Linking {abacusOttSelectionLabel(abacusCategory, abacusLevel)}… reopen OTT Studio if
                  this stays more than a few seconds.
                </p>
              ) : null}
              {!isAbacusProduct && chapterFolders.length ? (
                <SaFilterDropdown
                  label="Chapter"
                  value={chapterFolderId}
                  options={[
                    ...chapterFolders.map((f) => ({ value: f._id, label: f.name })),
                    { value: NEW_CHAPTER, label: "+ New chapter" },
                  ]}
                  onChange={setChapterFolderId}
                />
              ) : null}
              {!pickedChapter ? (
                <SaField
                  label={chapterFolders.length ? "New chapter name" : "Chapter name"}
                  value={chapter}
                  onChange={setChapter}
                  placeholder="e.g. Chapter 1 — Introduction"
                />
              ) : null}
              <SaField label="Video title" value={title} onChange={setTitle} placeholder="Enter video title" />
              <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
                Video file
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="video/*"
                className="mb-2 w-full rounded-xl border px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--m-chip-bg)] file:px-3 file:py-1.5 file:text-[13px] file:font-semibold"
                style={{ borderColor: "var(--m-border)", color: "var(--m-text-secondary)" }}
                onChange={(e) => onVideoFilePicked(e.target.files?.[0] || null)}
              />
              {selectedFile ? (
                <p
                  className="mb-2 flex items-center gap-1 text-xs"
                  style={{ color: "var(--m-text-muted)" }}
                >
                  <HardDrive className="h-3.5 w-3.5 shrink-0" />
                  Selected: {selectedFile.name} · {formatFileSize(selectedFile.size)}
                </p>
              ) : null}
              <SaButton
                label={saving && uploadPct > 0 ? `Uploading… ${uploadPct}%` : "Upload video"}
                onClick={() => void uploadSelectedVideo()}
                loading={saving && !fileUrl}
                disabled={!selectedFile || saving}
              />
              <div className="mb-1 mt-2 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
                Max quality
              </div>
              <SaChipRow
                items={QUALITY_OPTIONS.map((q) => ({ id: q, label: q }))}
                selected={maxStreamQuality}
                onSelect={setMaxStreamQuality}
              />
              <div className="mt-2">
                <OttPublishScheduleFields value={schedule} onChange={setSchedule} disabled={saving} compact />
              </div>
              <SaButton
                label="Save to OTT catalog"
                onClick={() => void saveVideo()}
                loading={saving && !!fileUrl}
                disabled={!fileUrl || !title.trim()}
              />
              {lastAddedBanner ? (
                <div
                  className="mt-3 rounded-xl border px-3 py-3 flex gap-2.5"
                  style={{
                    borderColor:
                      lastAddedBanner.banner.tone === "pending"
                        ? "rgba(214,137,16,0.45)"
                        : lastAddedBanner.banner.tone === "processing"
                          ? "rgba(37,99,235,0.35)"
                          : "rgba(30,123,82,0.35)",
                    background:
                      lastAddedBanner.banner.tone === "pending"
                        ? "rgba(214,137,16,0.1)"
                        : lastAddedBanner.banner.tone === "processing"
                          ? "rgba(37,99,235,0.08)"
                          : "rgba(30,123,82,0.1)",
                  }}
                  role="status"
                >
                  <CheckCircle2
                    className="h-5 w-5 shrink-0 mt-0.5"
                    style={{
                      color:
                        lastAddedBanner.banner.tone === "pending"
                          ? "#B7791F"
                          : lastAddedBanner.banner.tone === "processing"
                            ? "#2563EB"
                            : "#1E7B52",
                    }}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                      {lastAddedBanner.banner.headline}
                    </p>
                    <p className="text-xs leading-relaxed" style={{ color: "var(--m-text-secondary)" }}>
                      {lastAddedBanner.banner.body}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--m-text-muted)" }}>
                      {lastAddedBanner.meta.productName} · {lastAddedBanner.meta.subject}
                      {lastAddedBanner.meta.sizeLabel ? ` · ${lastAddedBanner.meta.sizeLabel}` : ""}
                    </p>
                    <button
                      type="button"
                      className="mt-1 text-xs font-bold"
                      style={{ color: "var(--m-accent)" }}
                      onClick={() => {
                        setTab("catalog");
                        if (lastAddedBanner.banner.showSyncHint) {
                          window.setTimeout(() => void refreshVideos(), 500);
                        }
                      }}
                    >
                      {lastAddedBanner.banner.showSyncHint ? "Open catalog →" : "View in catalog →"}
                    </button>
                  </div>
                </div>
              ) : null}
            </SaPanel>
          </>
        ) : null}

        {tab === "restrictions" ? (
          <Suspense fallback={<div className="py-16 text-center text-sm">Loading school access…</div>}>
            <OttSchoolAccessPanel embedded editorVariant="desktop" />
          </Suspense>
        ) : null}

        {tab === "catalog" ? (
          <>
            {productFilter}
            <SaSectionTitle>Catalog ({filtered.length})</SaSectionTitle>
            {!isAbacusProduct && catalogClassChips.length > 1 ? (
              <SaFilterDropdown
                label={`Filter by ${slotWord.toLowerCase()}`}
                value={catalogClassFilter}
                options={catalogClassChips.map((c) => ({ value: c.id, label: c.label }))}
                onChange={setCatalogClassFilter}
              />
            ) : null}
            {catalogSubjectChips.length > 1 ? (
              <SaFilterDropdown
                label={levelBased ? "Filter by category" : "Filter by subject"}
                value={catalogSubjectFilter}
                options={catalogSubjectChips.map((c) => ({ value: c.id, label: c.label }))}
                onChange={setCatalogSubjectFilter}
              />
            ) : null}
            {loading ? (
              <div className="py-12 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                Loading catalog…
              </div>
            ) : filtered.length === 0 ? (
              <div
                className="rounded-2xl border border-dashed py-10 text-center text-sm"
                style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}
              >
                No videos for this filter.
              </div>
            ) : isAbacusProduct ? (
              groupAbacusVideos(filtered, abacusCatalog).map((group) => (
                <div key={group.key} className="space-y-2">
                  <SaSectionTitle>{group.label}</SaSectionTitle>
                  {group.levels.map((level) => (
                    <div key={level.key} className="space-y-2">
                      <p className="px-1 text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                        {level.label}
                      </p>
                      {level.items.map((v) => (
                        <SaCatalogRow
                          key={v._id}
                          overline={v.chapter?.trim() || undefined}
                          title={v.title || "Untitled"}
                          subtitle={`${abacusVideoSlotLabel(v, abacusCatalog)} · ${v.productCode || ""}${v.maxStreamQuality ? ` · ${v.maxStreamQuality}` : ""} · ${ottDeliverySubtitle(v)}`}
                          actions={[
                            {
                              icon: PlayCircle,
                              label: "Preview",
                              onClick: () => void openPreview(v),
                              disabled: !hasOttCatalogPlayableSource(v),
                            },
                            ...(!v.downloadUrl || !v.streamVideoId
                              ? [
                                  {
                                    icon: CloudUpload,
                                    label: syncingId === v._id ? "Syncing…" : "Sync to cloud",
                                    onClick: () => void syncOttToCloud(v),
                                    disabled: syncingId === v._id,
                                  },
                                ]
                              : []),
                            { icon: Pencil, label: "Rename", onClick: () => void rename(v) },
                            { icon: Trash2, label: "Delete", onClick: () => void remove(v), danger: true },
                          ]}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              ))
            ) : (
              filtered.map((v, index) => (
                <div key={v._id}>
                  {videoCatalogShowsChapterHeader(filtered, index) ? (
                    <SaSectionTitle>{videoCatalogChapterLabel(v.chapter)}</SaSectionTitle>
                  ) : null}
                <SaCatalogRow
                  overline={undefined}
                  title={v.title || "Untitled"}
                  subtitle={`${v.classNumber != null && v.classNumber !== "" ? `${formatSlotLabel(String(v.classNumber))} · ` : ""}${extractPlainSubjectName(resolveCatalogSubjectName(v)) || "—"} · ${v.productCode}${v.maxStreamQuality ? ` · ${v.maxStreamQuality}` : ""} · ${ottDeliverySubtitle(v)}`}
                  actions={[
                    {
                      icon: PlayCircle,
                      label: "Preview",
                      onClick: () => void openPreview(v),
                      disabled: !hasOttCatalogPlayableSource(v),
                    },
                    ...(!v.downloadUrl || !v.streamVideoId
                      ? [
                          {
                            icon: CloudUpload,
                            label: syncingId === v._id ? "Syncing…" : "Sync to cloud",
                            onClick: () => void syncOttToCloud(v),
                            disabled: syncingId === v._id,
                          },
                        ]
                      : []),
                    { icon: Pencil, label: "Rename", onClick: () => void rename(v) },
                    { icon: Trash2, label: "Delete", onClick: () => void remove(v), danger: true },
                  ]}
                />
                </div>
              ))
            )}
          </>
        ) : null}
      </SuperAdminPageShell>
      {previewDialog}
      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && !renaming && setRenameTarget(null)}>
      <DialogContent className="sm:max-w-md viswam-sa-light">
        <DialogHeader>
          <DialogTitle>Edit video</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="ott-rename-chapter">Chapter name</Label>
            <Input
              id="ott-rename-chapter"
              value={renameChapter}
              onChange={(e) => setRenameChapter(e.target.value)}
              placeholder="e.g. Chapter 1 — Introduction"
              disabled={renaming}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ott-rename-title">Video title</Label>
          <Input
            id="ott-rename-title"
            value={renameTitle}
            onChange={(e) => setRenameTitle(e.target.value)}
            disabled={renaming}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submitRename();
            }}
          />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => setRenameTarget(null)} disabled={renaming}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void submitRename()} disabled={renaming}>
            {renaming ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
