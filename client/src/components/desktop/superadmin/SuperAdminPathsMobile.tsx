import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Layers,
  Loader2,
  Search,
} from "lucide-react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";
import { TopicPathContentEditor } from "./TopicPathContentEditor";
import { SaButton, SaChipRow, SaField, SaPanel } from "./ui";
import { sortByCatalogOrder } from "@/lib/catalog-order";
import {
  groupLearningPathsByTopic,
  learningPathSubjectName,
  type LearningPathContentRow,
} from "@/lib/learning-path-groups";
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  isLevelBasedProduct,
  normalizeClassNumber,
  provisionProductCurriculum,
  type Product,
} from "@/lib/products";
import { loadSuperAdminPathsCatalog } from "@/lib/super-admin/paths-catalog";
import { EduOTTVideoPlayerDialog } from "@/components/eduott/EduOTTVideoPlayerDialog";
import type { EduOTTVideoCardItem } from "@/components/eduott/EduOTTVideoCard";
import { isYoutubeContent } from "@/lib/learning-path-content";
import { resolveMediaUrl } from "@/lib/media-url";
import { useToast } from "@/hooks/use-toast";
import {
  assignContentToTopic,
  createChannelContent,
  deleteChannelContent,
  reorderChannelContent,
} from "@/lib/super-admin/content-catalog";
import { findProductByCode, sameProductCode } from "@/lib/super-admin/product-code";
import {
  buildSubjectCurriculumSlots,
  dedupeChipItems,
  extractPlainSubjectName,
} from "@/lib/super-admin/subject-slots";

const UNASSIGNED_PRODUCT_CODE = "__UNASSIGNED__";

type ProductGroup = {
  code: string;
  label: string;
  items: LearningPathContentRow[];
  topicCount: number;
  isUnassigned?: boolean;
};

type ActiveTopic = {
  key: string;
  label: string;
  classNumber: string;
  subjectId: string;
  subtitle: string;
};

function resolvePathRowProductCode(row: LearningPathContentRow): string {
  const direct = String(row.productCode || "").trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === "object") {
    const fromSubject = String(sub.productCode || "").trim();
    if (fromSubject) return fromSubject;
  }
  return "";
}

function rowTopicKey(row: LearningPathContentRow): string {
  return topicKeyFromMeta(String(row.classNumber || ""), learningPathSubjectName(row));
}

function topicKeyFromMeta(classNumber: string, subjectName: string): string {
  const subject = extractPlainSubjectName(subjectName) || "General";
  const classNum = String(classNumber || "").trim();
  return classNum ? `${classNum}::${subject.toLowerCase()}` : subject.toLowerCase();
}

function pathRowSubjectId(row: LearningPathContentRow): string {
  const s = row.subject;
  if (s && typeof s === "object" && s._id) return String(s._id);
  return "";
}

function groupProductsWithTopics(
  items: LearningPathContentRow[],
  products: Product[],
): ProductGroup[] {
  const normalized = items.map((row) => {
    const productCode = resolvePathRowProductCode(row) || row.productCode;
    return productCode && productCode !== row.productCode ? { ...row, productCode } : row;
  });

  const groups: ProductGroup[] = products.map((p) => {
    const filtered = normalized.filter((row) => sameProductCode(row.productCode, p.code));
    const sorted = sortByCatalogOrder(filtered);
    return {
      code: p.code,
      label: p.name || p.code,
      items: sorted,
      topicCount: groupLearningPathsByTopic(sorted).length,
    };
  });

  const orphans = sortByCatalogOrder(
    normalized.filter((row) => {
      const code = resolvePathRowProductCode(row);
      if (!code) return true;
      return !products.some((p) => sameProductCode(p.code, code));
    }),
  );

  if (orphans.length) {
    groups.unshift({
      code: UNASSIGNED_PRODUCT_CODE,
      label: "Other / no product tag",
      items: orphans,
      topicCount: groupLearningPathsByTopic(orphans).length,
      isUnassigned: true,
    });
  }

  return groups.sort((a, b) => {
    if (a.items.length !== b.items.length) return b.items.length - a.items.length;
    return a.label.localeCompare(b.label);
  });
}

function SaMessage({ text }: { text: string }) {
  if (!text) return null;
  const isError =
    text.includes("fail") || text.includes("Could not") || text.includes("Pick a");
  return (
    <p
      className="mb-3 rounded-xl px-3 py-2 text-sm"
      style={{
        background: isError ? "rgba(192,57,43,0.1)" : "var(--m-accent-muted)",
        color: isError ? "#C0392B" : "var(--m-accent)",
      }}
    >
      {text}
    </p>
  );
}

/** Desktop (.exe) Super Admin Paths — full parity with mobile SuperAdminPathsManager. */
export default function SuperAdminPathsMobile({ onBack }: { onBack?: () => void }) {
  const { toast } = useToast();
  const [bootLoading, setBootLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<LearningPathContentRow[]>([]);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<ActiveTopic | null>(null);

  const [classes, setClasses] = useState<{ classNumber: string; label?: string }[]>([]);
  const [subjects, setSubjects] = useState<
    { _id: string; name: string; classNumber?: string; board?: string }[]
  >([]);
  const [classNum, setClassNum] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [showNewTopic, setShowNewTopic] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadUrl, setUploadUrl] = useState("");
  const [uploadingYoutube, setUploadingYoutube] = useState(false);

  function isYoutubeUrl(url: string): boolean {
    const u = url.trim().toLowerCase();
    return u.includes("youtube.com") || u.includes("youtu.be");
  }

  const selectedProduct = useMemo(
    () => findProductByCode(products, selectedProductCode || ""),
    [products, selectedProductCode],
  );

  const productGroups = useMemo(() => groupProductsWithTopics(items, products), [items, products]);

  const selectedProductGroup = useMemo(
    () => productGroups.find((g) => g.code === selectedProductCode) ?? null,
    [productGroups, selectedProductCode],
  );

  const isUnassignedProduct = selectedProductGroup?.isUnassigned === true;

  const topicGroups = useMemo(
    () => (selectedProductGroup ? groupLearningPathsByTopic(selectedProductGroup.items) : []),
    [selectedProductGroup],
  );

  const topicItems = useMemo(() => {
    if (!activeTopic) return [];
    const group = topicGroups.find((t) => t.key === activeTopic.key);
    if (group) return group.items;
    return selectedProductGroup?.items.filter((row) => rowTopicKey(row) === activeTopic.key) ?? [];
  }, [activeTopic, topicGroups, selectedProductGroup]);

  const importCandidates = useMemo(() => {
    if (!selectedProductCode || !activeTopic || isUnassignedProduct) return [];
    return items.filter((row) => {
      if (!sameProductCode(row.productCode, selectedProductCode)) return false;
      return rowTopicKey(row) !== activeTopic.key;
    });
  }, [items, selectedProductCode, activeTopic, isUnassignedProduct]);

  const subjectSlots = useMemo(
    () => buildSubjectCurriculumSlots(selectedProduct ?? null, classNum, subjects),
    [selectedProduct, classNum, subjects],
  );

  const chipSubjects = useMemo(
    () =>
      dedupeChipItems(
        subjectSlots
          .filter((s) => s.provisioned && s.subjectId)
          .map((s) => ({ id: s.subjectId!, label: s.name, key: s.key })),
      ),
    [subjectSlots],
  );

  const catalogStats = useMemo(() => {
    const youtube = items.filter((r) => String(r.contentChannel || "").toLowerCase() !== "ott").length;
    const ott = items.filter((r) => String(r.contentChannel || "").toLowerCase() === "ott").length;
    return { total: items.length, youtube, ott };
  }, [items]);

  const levelBased = isLevelBasedProduct(selectedProduct);
  const classUnit = levelBased ? "level" : "class";

  const reloadItems = useCallback(async () => {
    const loaded = await loadSuperAdminPathsCatalog();
    setItems(loaded);
    return loaded;
  }, []);

  const loadBase = useCallback(async () => {
    setBootLoading(true);
    try {
      const [prods, loadedItems] = await Promise.all([fetchProducts(), reloadItems()]);
      setProducts(prods);
      if (!loadedItems.length) {
        setMsg("No path content returned — check backend connection and reload.");
      }
    } finally {
      setBootLoading(false);
    }
  }, [reloadItems]);

  const syncCurriculumForProduct = useCallback(async () => {
    if (
      !selectedProductCode ||
      selectedProductCode === UNASSIGNED_PRODUCT_CODE ||
      !selectedProduct
    ) {
      setClasses([]);
      setSubjects([]);
      setCurriculumLoading(false);
      return;
    }
    const classNumbers = getProductClassNumbers(selectedProduct);
    setCurriculumLoading(true);
    let data = await fetchProductCurriculum(selectedProductCode);

    const existingClassNums = new Set(
      (data?.classes || []).map((c) => normalizeClassNumber(String(c.classNumber))),
    );
    const needsProvision =
      classNumbers.length > 0 &&
      classNumbers.some((n) => !existingClassNums.has(normalizeClassNumber(n)));

    if (needsProvision) {
      setProvisioning(true);
      const result = await provisionProductCurriculum(selectedProductCode, { classNumbers });
      setProvisioning(false);
      if (!result.ok) {
        setMsg(result.message || "Could not sync curriculum");
      } else {
        data = await fetchProductCurriculum(selectedProductCode);
      }
    }

    if (data) {
      setClasses(data.classes);
      setSubjects(data.subjects);
      setClassNum((prev) => {
        if (prev && data.classes.some((c) => String(c.classNumber) === prev)) return prev;
        if (classNumbers.length) return classNumbers[0];
        return data.classes[0]?.classNumber || "";
      });
    } else {
      setClasses([]);
      setSubjects([]);
    }
    setCurriculumLoading(false);
  }, [selectedProductCode, selectedProduct]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!selectedProductCode) return;
    void syncCurriculumForProduct();
  }, [selectedProductCode, syncCurriculumForProduct]);

  useEffect(() => {
    if (!classNum || !chipSubjects.length) {
      setSubjectId("");
      return;
    }
    if (!chipSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(chipSubjects[0]?.id || "");
    }
  }, [classNum, chipSubjects, subjectId]);

  const goProducts = () => {
    setSelectedProductCode(null);
    setActiveTopic(null);
    setShowNewTopic(false);
    setQuery("");
  };

  const goTopics = () => {
    setActiveTopic(null);
    setShowNewTopic(false);
    setQuery("");
  };

  const openTopic = (topic: ActiveTopic) => {
    setActiveTopic(topic);
    setShowNewTopic(false);
    setQuery("");
    setUploadTitle("");
    setUploadUrl("");
  };

  const resolveSubjectId = useCallback(
    (classNumber: string, subjectName: string, fallbackRow?: LearningPathContentRow): string => {
      const fromRow = fallbackRow ? pathRowSubjectId(fallbackRow) : "";
      if (fromRow) return fromRow;
      const plain = extractPlainSubjectName(subjectName).toLowerCase();
      const match = subjects.find((s) => {
        if (classNumber && String(s.classNumber || "") !== String(classNumber)) return false;
        return extractPlainSubjectName(s.name).toLowerCase() === plain;
      });
      return match?._id || "";
    },
    [subjects],
  );

  const openExistingTopic = (key: string) => {
    const group = topicGroups.find((t) => t.key === key);
    if (!group) return;
    const sample = group.items[0];
    const classNumber = String(sample?.classNumber || "");
    openTopic({
      key: group.key,
      label: group.label,
      classNumber,
      subjectId: resolveSubjectId(classNumber, group.label, sample),
      subtitle: group.subtitle,
    });
  };

  const openNewTopic = () => {
    const slot = subjectSlots.find((s) => s.subjectId === subjectId);
    if (!classNum || !subjectId || !slot) {
      setMsg(`Pick a ${classUnit} and subject first`);
      return;
    }
    const label = extractPlainSubjectName(slot.name);
    openTopic({
      key: topicKeyFromMeta(classNum, label),
      label,
      classNumber: classNum,
      subjectId,
      subtitle: `${levelBased ? "Level" : "Class"} ${classNum} · new topic`,
    });
  };

  const importToTopic = async (contentId: string) => {
    if (!selectedProductCode || !activeTopic?.subjectId) {
      setMsg("Topic subject is not set — open Products and sync curriculum first");
      return;
    }
    setImporting(true);
    const res = await assignContentToTopic(contentId, {
      productCode: selectedProductCode,
      subjectId: activeTopic.subjectId,
      classNumber: activeTopic.classNumber,
      catalogOrder: topicItems.length + 1,
    });
    setImporting(false);
    if (res.ok) {
      setMsg("Added to topic");
      await reloadItems();
    } else {
      setMsg(res.message || "Could not import");
    }
  };

  const uploadYoutubeToTopic = async () => {
    if (!selectedProductCode || !activeTopic?.subjectId) {
      setMsg("Topic subject is not set — open Products and sync curriculum first");
      return;
    }
    const url = uploadUrl.trim();
    const title = uploadTitle.trim();
    if (!isYoutubeUrl(url)) {
      toast({
        title: "YouTube only",
        description: "Paste a valid youtube.com or youtu.be link.",
        variant: "destructive",
      });
      return;
    }
    if (!title) {
      toast({
        title: "Title required",
        description: "Enter a title for this learning path video.",
        variant: "destructive",
      });
      return;
    }
    setUploadingYoutube(true);
    const res = await createChannelContent({
      contentChannel: "learning_path",
      productCode: selectedProductCode,
      subjectId: activeTopic.subjectId,
      classNumber: activeTopic.classNumber,
      title,
      fileUrl: url,
      catalogOrder: topicItems.length + 1,
    });
    setUploadingYoutube(false);
    if (res.ok) {
      setUploadTitle("");
      setUploadUrl("");
      setMsg("Video uploaded to topic");
      toast({ title: "Video added to learning path" });
      await reloadItems();
    } else {
      setMsg(res.message || "Could not upload");
      toast({ title: "Upload failed", description: res.message, variant: "destructive" });
    }
  };

  const saveTopicOrder = async (orderedIds: string[]): Promise<boolean> => {
    setSavingOrder(true);
    const res = await reorderChannelContent(orderedIds);
    setSavingOrder(false);
    if (res.ok) {
      setMsg("Play order saved");
      await reloadItems();
      return true;
    }
    setMsg(res.message || "Could not save order");
    return false;
  };

  const openPreview = (item: LearningPathContentRow) => {
    const url = String(item.fileUrl || "").trim();
    if (!url) {
      toast({ title: "No preview", description: "This item has no media URL.", variant: "destructive" });
      return;
    }
    if (isYoutubeContent(item)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    setPreview(item);
  };

  const removeFromTopic = (id: string) => {
    if (!window.confirm("Remove this item from the catalog entirely?")) return;
    void (async () => {
      const res = await deleteChannelContent(id);
      if (res.ok) {
        setMsg("Removed");
        await reloadItems();
      } else {
        setMsg(res.message || "Delete failed");
      }
    })();
  };

  const q = query.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!q) return productGroups;
    return productGroups.filter(
      (g) => g.label.toLowerCase().includes(q) || g.code.toLowerCase().includes(q),
    );
  }, [productGroups, q]);

  const filteredTopics = useMemo(() => {
    if (!q) return topicGroups;
    return topicGroups.filter(
      (t) => t.label.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q),
    );
  }, [topicGroups, q]);

  const shellTitle = activeTopic
    ? activeTopic.label
    : selectedProductGroup
      ? selectedProductGroup.label
      : "Paths";

  const shellSubtitle = activeTopic
    ? `${selectedProductGroup?.label || ""} · ${activeTopic.subtitle}`
    : selectedProductGroup
      ? `${selectedProductGroup.items.length} items · import from catalog & set play order`
      : `${catalogStats.total} items (${catalogStats.youtube} YouTube, ${catalogStats.ott} OTT)`;

  const renderSearch = (placeholder: string) => (
    <div className="relative mb-4">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
        style={{ color: "var(--m-text-muted)" }}
      />
      <input
        className="w-full rounded-2xl border py-3 pl-9 pr-3 text-sm outline-none"
        style={{
          background: "var(--m-surface)",
          borderColor: "var(--m-border)",
          color: "var(--m-text)",
        }}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );

  const renderCardRow = (
    key: string,
    icon: React.ReactNode,
    title: string,
    subtitle: string,
    onClick: () => void,
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 border-b py-3 text-left last:border-b-0"
      style={{ borderColor: "var(--m-border)" }}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: "rgba(0,168,107,0.1)" }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold" style={{ color: "var(--m-text)" }}>
          {title}
        </div>
        <div className="truncate text-sm" style={{ color: "var(--m-text-muted)" }}>
          {subtitle}
        </div>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0" style={{ color: "var(--m-text-muted)" }} />
    </button>
  );

  return (
    <SuperAdminPageShell
      title={shellTitle}
      subtitle={shellSubtitle}
      showBack={false}
    >
      {bootLoading ? (
        <div className="flex flex-col items-center gap-3 py-20">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--m-accent)" }} />
          <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading learning paths…
          </p>
        </div>
      ) : (
        <>
          <SaMessage text={msg} />

          {activeTopic && selectedProductGroup ? (
            <>
              <button
                type="button"
                onClick={goTopics}
                className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
                style={{ color: "var(--m-accent)" }}
              >
                <ChevronLeft className="h-4 w-4" />
                {selectedProductGroup.label}
              </button>
              <SaPanel
                title="Upload YouTube video"
                subtitle="Add a new learning path video directly to this topic"
              >
                <SaField
                  label="Video title"
                  value={uploadTitle}
                  onChange={setUploadTitle}
                  placeholder="Enter your video title"
                />
                <SaField
                  label="YouTube URL"
                  value={uploadUrl}
                  onChange={setUploadUrl}
                  placeholder="https://www.youtube.com/watch?v=..."
                />
                <SaButton
                  label={uploadingYoutube ? "Uploading…" : "Upload to topic"}
                  onClick={() => void uploadYoutubeToTopic()}
                  loading={uploadingYoutube}
                  disabled={!uploadTitle.trim() || !uploadUrl.trim()}
                />
              </SaPanel>
              <TopicPathContentEditor
                topicSubtitle={activeTopic.subtitle}
                items={topicItems}
                importCandidates={importCandidates}
                onReorder={saveTopicOrder}
                onImport={importToTopic}
                onRemove={removeFromTopic}
                onPreview={openPreview}
                importing={importing}
                savingOrder={savingOrder}
              />
            </>
          ) : selectedProductGroup ? (
            <>
              <button
                type="button"
                onClick={goProducts}
                className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
                style={{ color: "var(--m-accent)" }}
              >
                <ChevronLeft className="h-4 w-4" />
                All products
              </button>
              {renderSearch("Search topics…")}

              {showNewTopic && !isUnassignedProduct ? (
                <SaPanel
                  title="New topic"
                  subtitle={`Choose ${classUnit} and subject — then add videos`}
                >
                  {curriculumLoading || provisioning ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="h-6 w-6 animate-spin" style={{ color: "var(--m-primary)" }} />
                    </div>
                  ) : (
                    <>
                      <SaChipRow
                        items={dedupeChipItems(
                          classes.map((c) => ({
                            id: c.classNumber,
                            label:
                              c.label ||
                              (levelBased ? `Level ${c.classNumber}` : `Class ${c.classNumber}`),
                            key: `cls-${c.classNumber}`,
                          })),
                        )}
                        selected={classNum}
                        onSelect={setClassNum}
                      />
                      {chipSubjects.length ? (
                        <SaChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
                      ) : (
                        <p className="mb-3 text-sm" style={{ color: "var(--m-text-muted)" }}>
                          No subjects for this {classUnit}. Set up the product catalog first.
                        </p>
                      )}
                      <SaButton label="Open topic" onClick={openNewTopic} />
                      <SaButton label="Cancel" variant="outline" onClick={() => setShowNewTopic(false)} />
                    </>
                  )}
                </SaPanel>
              ) : !isUnassignedProduct ? (
                <SaButton label="Add topic" onClick={() => setShowNewTopic(true)} />
              ) : null}

              <SaPanel title={`Topics (${filteredTopics.length})`}>
                {!filteredTopics.length ? (
                  <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                    No topics yet. Tap &quot;Add topic&quot; to pick a {classUnit} and subject, then assign
                    videos.
                  </p>
                ) : (
                  filteredTopics.map((topic) =>
                    renderCardRow(
                      topic.key,
                      <FolderOpen className="h-5 w-5" style={{ color: "var(--m-accent)" }} />,
                      topic.label,
                      topic.subtitle,
                      () => openExistingTopic(topic.key),
                    ),
                  )
                )}
              </SaPanel>
            </>
          ) : (
            <>
              {renderSearch("Search products…")}
              <SaPanel
                title="Products"
                subtitle="Products with content appear first — YouTube + OTT from your catalog"
              >
                {!filteredProducts.length ? (
                  <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                    No products. Create a product in Modules → Products, then return here.
                  </p>
                ) : (
                  filteredProducts.map((group) =>
                    renderCardRow(
                      group.code,
                      <Layers className="h-5 w-5" style={{ color: "var(--m-primary)" }} />,
                      group.label,
                      (group.items.length
                        ? `${group.topicCount} topic${group.topicCount === 1 ? "" : "s"} · ${group.items.length} item${group.items.length === 1 ? "" : "s"}`
                        : "No content yet") +
                        (group.isUnassigned ? " · legacy rows without product code" : ""),
                      () => {
                        setSelectedProductCode(group.code);
                        setQuery("");
                      },
                    ),
                  )
                )}
              </SaPanel>
            </>
          )}
        </>
      )}

      {preview?.fileUrl ? (
        <EduOTTVideoPlayerDialog
          video={{
            _id: preview._id,
            id: preview._id,
            title: preview.title || "Video",
            fileUrl: preview.fileUrl,
            videoUrl: resolveMediaUrl(preview.fileUrl),
          } satisfies EduOTTVideoCardItem}
          open
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
          meta={{
            classNumber: preview.classNumber,
            productCode: preview.productCode,
          }}
        />
      ) : null}
    </SuperAdminPageShell>
  );
}
