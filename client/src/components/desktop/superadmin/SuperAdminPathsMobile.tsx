import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Layers,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";
import { TopicPathContentEditor } from "./TopicPathContentEditor";
import { SaButton, SaField, SaPanel } from "./ui";
import { fetchProducts, type Product } from "@/lib/products";
import {
  createPathTopicFolder,
  deletePathTopicFolder,
  fetchPathTopicFolders,
  reactivatePathTopicFolder,
  reorderPathTopicFolders,
  updatePathTopicFolder,
  type PathTopicFolder,
} from "@/lib/super-admin/path-topic-folders";
import {
  assignContentToTopic,
  reorderChannelContent,
  unassignContentFromTopicFolder,
} from "@/lib/super-admin/content-catalog";
import {
  catalogRowsForProduct,
  isContentStudioPathRow,
  isOttCatalogRow,
  loadSuperAdminPathsCatalog,
} from "@/lib/super-admin/paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import {
  getYouTubeEmbedUrl,
  isDocumentContent,
  isOttVideoContent,
  isYoutubeContent,
  normalizeLearningPathItem,
} from "@/lib/learning-path-content";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { useOttCatalogPreview } from "@/hooks/useOttCatalogPreview";
import { EduOTTVideoPlayerDialog } from "@/components/eduott/EduOTTVideoPlayerDialog";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  childFolders,
  computeExactProductBrowseStats,
  countItemsInFolderTree,
  folderById,
  folderParentId,
  folderSubtitle,
  foldersForProductExact,
  itemsAssignedToProductFolders,
  productBrowseStatsSubtitle,
} from "@/lib/super-admin/paths-folder-tree";
import { sortByCatalogOrder } from "@/lib/catalog-order";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";
import { nativeConfirm, releaseRadixDialogLock } from "@/lib/radix-dialog-lock";
import { useModuleUsageIframePlayback } from "@/hooks/use-module-usage-tracker";

type ProductGroup = {
  code: string;
  label: string;
  folderCount: number;
  itemCount: number;
};

function SaMessage({ text }: { text: string }) {
  if (!text) return null;
  const isError =
    text.includes("fail") ||
    text.includes("Could not") ||
    text.includes("Pick a") ||
    text.includes("already exists");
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

/** Desktop Super Admin Paths — folder structure + import from OTT & Content Studio. */
export default function SuperAdminPathsMobile({ onBack }: { onBack?: () => void }) {
  const ottPreview = useOttCatalogPreview();
  const [bootLoading, setBootLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [allFolders, setAllFolders] = useState<PathTopicFolder[]>([]);
  const foldersRequestRef = useRef(0);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [savingFolderOrder, setSavingFolderOrder] = useState(false);
  const [catalog, setCatalog] = useState<LearningPathContentRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [restoringFolderId, setRestoringFolderId] = useState<string | null>(null);
  const [showRemovedFolders, setShowRemovedFolders] = useState(false);
  const [youtubePreview, setYoutubePreview] = useState<LearningPathContentRow | null>(null);
  const [docPreview, setDocPreview] = useState<LearningPathContentRow | null>(null);
  useModuleUsageIframePlayback(
    Boolean(youtubePreview && getYouTubeEmbedUrl(String(youtubePreview.fileUrl || ""))),
  );

  const activeAllFolders = useMemo(
    () => allFolders.filter((folder) => folder.isActive !== false),
    [allFolders],
  );

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products) {
      map.set(product.code, computeExactProductBrowseStats(activeAllFolders, catalog, product.code).rootFolderCount);
    }
    return map;
  }, [activeAllFolders, catalog, products]);

  const itemCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products) {
      map.set(product.code, computeExactProductBrowseStats(activeAllFolders, catalog, product.code).itemCount);
    }
    return map;
  }, [activeAllFolders, catalog, products]);

  const productGroups = useMemo((): ProductGroup[] => {
    return products
      .map((p) => ({
        code: p.code,
        label: p.name || p.code,
        folderCount: folderCounts.get(p.code) ?? 0,
        itemCount: itemCounts.get(p.code) ?? 0,
      }))
      .sort((a, b) => {
        if (a.folderCount !== b.folderCount) return b.folderCount - a.folderCount;
        return a.label.localeCompare(b.label);
      });
  }, [products, folderCounts, itemCounts]);

  const selectedProductGroup = useMemo(
    () => productGroups.find((g) => g.code === selectedProductCode) ?? null,
    [productGroups, selectedProductCode],
  );

  const productFolders = useMemo(() => {
    if (!selectedProductCode) return [];
    return foldersForProductExact(allFolders, selectedProductCode);
  }, [allFolders, selectedProductCode]);

  const currentFolder = useMemo(
    () => folderById(productFolders, currentFolderId),
    [productFolders, currentFolderId],
  );

  const currentFolderActive = currentFolder?.isActive !== false;

  const visibleChildFolders = useMemo(
    () => childFolders(productFolders, currentFolderId),
    [productFolders, currentFolderId],
  );

  const activeChildFolders = useMemo(
    () => visibleChildFolders.filter((folder) => folder.isActive !== false),
    [visibleChildFolders],
  );

  const removedChildFolders = useMemo(
    () => visibleChildFolders.filter((folder) => folder.isActive === false),
    [visibleChildFolders],
  );

  const resetInteractionState = useCallback(() => {
    ottPreview.closePreview();
    setYoutubePreview(null);
    setDocPreview(null);
    setImporting(false);
    setCreatingFolder(false);
    setSavingRename(false);
    setSavingOrder(false);
    releaseRadixDialogLock();
  }, [ottPreview]);

  const [foldersError, setFoldersError] = useState("");
  const reloadAllFolders = useCallback(async () => {
    const requestId = ++foldersRequestRef.current;
    try {
      const rows = await fetchPathTopicFolders(undefined, { includeInactive: true });
      if (requestId !== foldersRequestRef.current) return;
      setAllFolders(rows);
      setFoldersError("");
    } catch (err) {
      // keep the folders already on screen; say the refresh failed
      if (requestId === foldersRequestRef.current) setFoldersError(loadErrorMessage(err, "folders"));
    }
  }, []);

  const [catalogError, setCatalogError] = useState("");
  const [productsError, setProductsError] = useState("");
  const reloadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const { rows, errors } = await loadSuperAdminPathsCatalog();
      setCatalog(rows);
      setCatalogError(errors.length ? `Could not load the content catalog: ${errors[0]}` : "");
      if (errors.length) {
        setMsg(
          errors.some((e) => e.toLowerCase().includes("invalid channel"))
            ? "Could not load the content catalog. Restart the backend, or run the desktop app with npm run start:local."
            : `Could not load some content: ${errors[0]}`,
        );
      }
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadBase = useCallback(async () => {
    setBootLoading(true);
    try {
      const [prods, loadedFolders, catalogResult] = await Promise.all([
        fetchProducts({ strict: true })
          .then((list) => {
            setProductsError("");
            return list;
          })
          .catch((err: unknown) => {
            // shown instead of "No products. Create a product…" (F-7)
            setProductsError(loadErrorMessage(err, "products"));
            return [];
          }),
        fetchPathTopicFolders(undefined, { includeInactive: true }).catch((err: unknown) => {
          setFoldersError(loadErrorMessage(err, "folders"));
          return null;
        }),
        loadSuperAdminPathsCatalog(),
      ]);
      setProducts(prods);
      foldersRequestRef.current += 1;
      if (loadedFolders) {
        setAllFolders(loadedFolders);
        setFoldersError("");
      }
      setCatalog(catalogResult.rows);
      // first open used to drop these errors, so editors showed "No content" during an outage (HUI-072)
      setCatalogError(catalogResult.errors.length ? `Could not load the content catalog: ${catalogResult.errors[0]}` : "");
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => () => releaseRadixDialogLock(), []);

  useEffect(() => {
    if (!selectedProductCode) {
      setCatalog([]);
      return;
    }
    void reloadCatalog();
  }, [selectedProductCode, reloadCatalog]);

  const productCatalog = useMemo(
    () =>
      selectedProductCode
        ? catalogRowsForProduct(catalog, selectedProductCode, selectedProductGroup?.label)
        : [],
    [catalog, selectedProductCode, selectedProductGroup?.label],
  );

  const folderItems = useMemo(() => {
    if (!currentFolderId) return [];
    const folderId = normalizePathTopicFolderId(currentFolderId);
    if (!folderId) return [];
    return sortByCatalogOrder(
      catalog.filter((row) => normalizePathTopicFolderId(row.pathTopicFolderId) === folderId),
    );
  }, [catalog, currentFolderId]);

  const catalogItemsInProductFolders = useMemo(
    () => itemsAssignedToProductFolders(catalog, productFolders),
    [catalog, productFolders],
  );

  const importCandidates = useMemo(() => {
    if (!currentFolderId) return [];
    return productCatalog.filter(
      (row) => String(row.pathTopicFolderId || "") !== String(currentFolderId),
    );
  }, [productCatalog, currentFolderId]);

  const ottImportCandidates = useMemo(
    () => importCandidates.filter(isOttCatalogRow),
    [importCandidates],
  );

  const contentStudioImportCandidates = useMemo(
    () => importCandidates.filter(isContentStudioPathRow),
    [importCandidates],
  );

  const handleImportContent = async (contentId: string) => {
    if (!selectedProductCode || !currentFolderId) return;
    if (!currentFolderActive) {
      setMsg("This folder was removed. Restore it or open an active folder to import content.");
      return;
    }
    setImporting(true);
    try {
      const res = await assignContentToTopic(contentId, {
        productCode: selectedProductCode,
        pathTopicFolderId: currentFolderId,
        catalogOrder: folderItems.length + 1,
      });
      if (!res.ok) {
        setMsg(res.message || "Could not import video");
        return;
      }
      setMsg("Video added to this folder");
      await Promise.all([reloadCatalog(), reloadAllFolders()]);
    } finally {
      setImporting(false);
      releaseRadixDialogLock();
    }
  };

  const handleRemoveContent = (contentId: string) => {
    ottPreview.closePreview();
    setYoutubePreview(null);
    if (!nativeConfirm("Remove this video from the folder? It stays in OTT / Content Studio.")) return;
    void (async () => {
      try {
        const res = await unassignContentFromTopicFolder(contentId);
        if (!res.ok) {
          setMsg(res.message || "Could not remove video");
          return;
        }
        setMsg("Video removed from folder");
        await Promise.all([reloadCatalog(), reloadAllFolders()]);
      } finally {
        resetInteractionState();
      }
    })();
  };

  const handleReorderContent = async (orderedIds: string[]): Promise<boolean> => {
    setSavingOrder(true);
    try {
      const res = await reorderChannelContent(orderedIds);
      if (!res.ok) {
        setMsg(res.message || "Could not save order");
        return false;
      }
      await reloadCatalog();
      return true;
    } finally {
      setSavingOrder(false);
      releaseRadixDialogLock();
    }
  };

  const handlePreviewContent = (item: LearningPathContentRow) => {
    if (isYoutubeContent(item)) {
      setYoutubePreview(item);
      return;
    }
    if (isOttVideoContent(item) || String(item.contentChannel || "").toLowerCase() === "ott") {
      void ottPreview.openPreview({
        _id: item._id,
        title: item.title,
        fileUrl: item.fileUrl,
        fileUrls: item.fileUrls,
        downloadUrl: item.downloadUrl,
        streamVideoId: item.streamVideoId,
      });
      return;
    }
    const embed = getYouTubeEmbedUrl(String(item.fileUrl || ""));
    if (embed) {
      setYoutubePreview(item);
      return;
    }
    if (isDocumentContent(normalizeLearningPathItem(item))) {
      setDocPreview(item);
      return;
    }
    setMsg("No preview available for this item");
  };

  const goProducts = () => {
    setSelectedProductCode(null);
    setCurrentFolderId(null);
    setShowNewFolder(false);
    setNewFolderName("");
    setEditingFolderId(null);
    setEditingFolderName("");
    setQuery("");
  };

  const goBackFolder = () => {
    if (currentFolder) {
      setCurrentFolderId(folderParentId(currentFolder));
    } else {
      goProducts();
      return;
    }
    setShowNewFolder(false);
    setNewFolderName("");
    setEditingFolderId(null);
    setEditingFolderName("");
    setQuery("");
  };

  const openFolder = (folderId: string) => {
    const folder = folderById(productFolders, folderId);
    if (folder?.isActive === false) {
      setMsg("This folder was removed. Restore it from the list below, then open it again.");
      return;
    }
    setCurrentFolderId(folderId);
    setShowNewFolder(false);
    setNewFolderName("");
    setEditingFolderId(null);
    setEditingFolderName("");
    setQuery("");
  };

  const restoreFolder = (folderId: string) => {
    void (async () => {
      setRestoringFolderId(folderId);
      const res = await reactivatePathTopicFolder(folderId);
      setRestoringFolderId(null);
      if (!res.ok) {
        setMsg(res.message || "Could not restore folder");
        return;
      }
      setMsg("Folder restored — re-import videos if they were removed from this folder");
      await reloadAllFolders();
    })();
  };

  const startRenameFolder = (folder: PathTopicFolder) => {
    setEditingFolderId(folder._id);
    setEditingFolderName(folder.name);
  };

  const cancelRenameFolder = () => {
    setEditingFolderId(null);
    setEditingFolderName("");
  };

  const saveRenameFolder = async () => {
    if (!editingFolderId) return;
    const name = editingFolderName.trim();
    if (!name) {
      setMsg("Enter a folder name");
      return;
    }
    setSavingRename(true);
    const res = await updatePathTopicFolder(editingFolderId, { name });
    setSavingRename(false);
    if (!res.ok) {
      setMsg(res.message || "Could not rename folder");
      return;
    }
    setMsg("Folder renamed");
    cancelRenameFolder();
    await reloadAllFolders();
  };

  const moveFolder = async (folderId: string, direction: -1 | 1) => {
    if (!selectedProductCode || savingFolderOrder) return;
    const orderedIds = activeChildFolders.map((folder) => folder._id);
    const fromIndex = orderedIds.indexOf(folderId);
    const toIndex = fromIndex + direction;
    if (fromIndex < 0 || toIndex < 0 || toIndex >= orderedIds.length) return;

    [orderedIds[fromIndex], orderedIds[toIndex]] = [orderedIds[toIndex], orderedIds[fromIndex]];
    const orderById = new Map(orderedIds.map((id, index) => [id, index + 1]));
    setAllFolders((folders) =>
      folders.map((folder) => {
        const sortOrder = orderById.get(folder._id);
        return sortOrder === undefined ? folder : { ...folder, sortOrder };
      }),
    );
    setSavingFolderOrder(true);
    const res = await reorderPathTopicFolders(selectedProductCode, currentFolderId, orderedIds);
    setSavingFolderOrder(false);
    if (!res.ok) {
      setMsg(res.message || "Could not save folder order");
      await reloadAllFolders();
      return;
    }
    setMsg("Folder order saved");
  };

  const createFolder = async () => {
    if (!selectedProductCode) return;
    const name = newFolderName.trim();
    if (!name) {
      setMsg("Enter a folder name");
      return;
    }
    setCreatingFolder(true);
    try {
      const res = await createPathTopicFolder({
        productCode: selectedProductCode,
        name,
        parentFolderId: currentFolderId,
      });
      if (!res.ok) {
        setMsg(res.message || "Could not create folder");
        return;
      }
      setMsg(currentFolderId ? "Subfolder created" : "Folder created");
      setNewFolderName("");
      setShowNewFolder(false);
      await reloadAllFolders();
    } finally {
      setCreatingFolder(false);
      releaseRadixDialogLock();
    }
  };

  const removeFolder = (folderId: string) => {
    ottPreview.closePreview();
    setYoutubePreview(null);
    if (!nativeConfirm("Delete this folder? Videos assigned to it will become unassigned.")) return;
    const parentAfterDelete =
      currentFolderId === folderId
        ? folderParentId(folderById(productFolders, folderId) || { parentFolderId: null })
        : currentFolderId;
    void (async () => {
      try {
        const res = await deletePathTopicFolder(folderId);
        if (!res.ok) {
          setMsg(res.message || "Could not delete folder");
          return;
        }
        setMsg("Folder deleted");
        if (currentFolderId === folderId) {
          setCurrentFolderId(parentAfterDelete);
          setShowNewFolder(false);
          setNewFolderName("");
          setEditingFolderId(null);
          setEditingFolderName("");
        }
        await reloadAllFolders();
        await reloadCatalog();
      } finally {
        resetInteractionState();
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

  const filteredChildFolders = useMemo(() => {
    if (!q) return activeChildFolders;
    return activeChildFolders.filter((folder) => folder.name.toLowerCase().includes(q));
  }, [activeChildFolders, q]);

  const filteredRemovedFolders = useMemo(() => {
    if (!q) return removedChildFolders;
    return removedChildFolders.filter((folder) => folder.name.toLowerCase().includes(q));
  }, [removedChildFolders, q]);

  const backLabel = currentFolder
    ? folderById(productFolders, folderParentId(currentFolder))?.name || selectedProductGroup?.label || "Back"
    : selectedProductGroup?.label || "All products";

  const shellTitle = currentFolder?.name || selectedProductGroup?.label || "Paths";

  const shellSubtitle = currentFolder
    ? `${selectedProductGroup?.label || ""} · ${folderSubtitle(
        currentFolder._id,
        productFolders,
        countItemsInFolderTree(catalogItemsInProductFolders, productFolders, currentFolder._id),
      )} · import Viswam OTT & Content Studio videos below`
    : selectedProductGroup
      ? `${activeChildFolders.length} folder${activeChildFolders.length === 1 ? "" : "s"} at this level · open a folder to import videos`
      : "Choose a product, then create topic folders for its learning path";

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
    <SuperAdminPageShell title={shellTitle} subtitle={shellSubtitle} showBack={false}>
      {bootLoading ? (
        <div className="flex flex-col items-center gap-3 py-20">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--m-accent)" }} />
          <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading paths…
          </p>
        </div>
      ) : (
        <>
          <SaMessage text={msg} />

          {selectedProductGroup ? (
            <>
              <button
                type="button"
                onClick={goBackFolder}
                className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
                style={{ color: "var(--m-accent)" }}
              >
                <ChevronLeft className="h-4 w-4" />
                {currentFolder ? backLabel : "All products"}
              </button>
              {renderSearch("Search folders…")}

              {showNewFolder ? (
                <SaPanel
                  title={currentFolder ? "New subfolder" : "New folder"}
                  subtitle="Type any name you want — e.g. Unit 1, Week 2, Introduction"
                >
                  <SaField
                    label="Folder name"
                    value={newFolderName}
                    onChange={setNewFolderName}
                    placeholder="Your custom topic name"
                  />
                  <SaButton
                    label={creatingFolder ? "Creating…" : currentFolder ? "Create subfolder" : "Create folder"}
                    onClick={() => void createFolder()}
                    loading={creatingFolder}
                    disabled={!newFolderName.trim()}
                  />
                  <SaButton label="Cancel" variant="outline" onClick={() => setShowNewFolder(false)} />
                </SaPanel>
              ) : (
                <SaButton
                  label={currentFolder ? "Add subfolder" : "Add folder"}
                  onClick={() => setShowNewFolder(true)}
                />
              )}

              <SaPanel
                title={`Folders (${filteredChildFolders.length})`}
                subtitle={
                  currentFolder
                    ? "Open a subfolder or go back to add folders at another level"
                    : "Create folders with any names you want — teachers and students will see this structure"
                }
              >
                {!filteredChildFolders.length && foldersError ? (
                  <LoadError message={foldersError} onRetry={() => void reloadAllFolders()} />
                ) : !filteredChildFolders.length ? (
                  <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                    {currentFolder
                      ? "No subfolders yet. Tap Add subfolder to create one."
                      : removedChildFolders.length > 0
                        ? 'No active folders. Tap "Add folder" to create one, or show removed folders below to restore.'
                        : 'No folders yet. Tap "Add folder" and name your first topic.'}
                  </p>
                ) : (
                  filteredChildFolders.map((folder) => {
                    const videoCount = countItemsInFolderTree(
                      catalogItemsInProductFolders,
                      productFolders,
                      folder._id,
                    );
                    const subtitle = folderSubtitle(folder._id, productFolders, videoCount);
                    const isEditing = editingFolderId === folder._id;
                    const folderIndex = activeChildFolders.findIndex((row) => row._id === folder._id);
                    return (
                      <div
                        key={folder._id}
                        className="flex items-center gap-2 border-b py-2 last:border-b-0"
                        style={{ borderColor: "var(--m-border)" }}
                      >
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                          style={{ background: "rgba(0,168,107,0.1)" }}
                        >
                          <FolderOpen className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
                        </div>
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex flex-col gap-2">
                              <input
                                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                                style={{
                                  background: "var(--m-surface)",
                                  borderColor: "var(--m-border)",
                                  color: "var(--m-text)",
                                }}
                                value={editingFolderName}
                                onChange={(e) => setEditingFolderName(e.target.value)}
                                autoFocus
                              />
                              <div className="flex gap-2">
                                <SaButton
                                  label={savingRename ? "Saving…" : "Save name"}
                                  onClick={() => void saveRenameFolder()}
                                  loading={savingRename}
                                  disabled={!editingFolderName.trim()}
                                />
                                <SaButton label="Cancel" variant="outline" onClick={cancelRenameFolder} />
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="w-full text-left"
                              onClick={() => openFolder(folder._id)}
                            >
                              <div
                                className="truncate text-base font-bold"
                                style={{ color: "var(--m-text)" }}
                              >
                                {folder.name}
                              </div>
                              <div className="truncate text-sm" style={{ color: "var(--m-text-muted)" }}>
                                {subtitle}
                              </div>
                            </button>
                          )}
                        </div>
                        {!isEditing ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              className="rounded-lg p-2 disabled:opacity-30"
                              aria-label={`Move ${folder.name} up`}
                              title="Move up"
                              disabled={savingFolderOrder || folderIndex <= 0}
                              onClick={() => void moveFolder(folder._id, -1)}
                            >
                              <ArrowUp className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-2 disabled:opacity-30"
                              aria-label={`Move ${folder.name} down`}
                              title="Move down"
                              disabled={savingFolderOrder || folderIndex === activeChildFolders.length - 1}
                              onClick={() => void moveFolder(folder._id, 1)}
                            >
                              <ArrowDown className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-2"
                              aria-label={`Rename ${folder.name}`}
                              onClick={() => startRenameFolder(folder)}
                            >
                              <Pencil className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-2"
                              aria-label={`Delete ${folder.name}`}
                              onClick={() => removeFolder(folder._id)}
                            >
                              <Trash2 className="h-4 w-4" style={{ color: "#C0392B" }} />
                            </button>
                            <button type="button" onClick={() => openFolder(folder._id)} aria-label={`Open ${folder.name}`}>
                              <ChevronRight className="h-5 w-5" style={{ color: "var(--m-text-muted)" }} />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </SaPanel>

              {removedChildFolders.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="mb-3 text-sm font-medium"
                    style={{ color: "var(--m-text-muted)" }}
                    onClick={() => setShowRemovedFolders((open) => !open)}
                  >
                    {showRemovedFolders
                      ? "Hide removed folders"
                      : `Show ${removedChildFolders.length} removed folder${removedChildFolders.length === 1 ? "" : "s"}`}
                  </button>
                  {showRemovedFolders ? (
                    <SaPanel
                      title={`Removed (${filteredRemovedFolders.length})`}
                      subtitle="These folders are hidden from teachers and students"
                    >
                      {!filteredRemovedFolders.length ? (
                        <p className="py-4 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                          No removed folders match your search.
                        </p>
                      ) : (
                        filteredRemovedFolders.map((folder) => (
                          <div
                            key={folder._id}
                            className="flex items-center gap-2 border-b py-2 last:border-b-0"
                            style={{ borderColor: "var(--m-border)" }}
                          >
                            <div
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                              style={{ background: "rgba(0,0,0,0.04)" }}
                            >
                              <FolderOpen className="h-5 w-5" style={{ color: "var(--m-text-muted)" }} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-base font-medium" style={{ color: "var(--m-text-muted)" }}>
                                {folder.name}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="rounded-lg p-2"
                              aria-label={`Restore ${folder.name}`}
                              disabled={restoringFolderId === folder._id}
                              onClick={() => restoreFolder(folder._id)}
                            >
                              {restoringFolderId === folder._id ? (
                                <Loader2 className="h-4 w-4 animate-spin" style={{ color: "var(--m-accent)" }} />
                              ) : (
                                <RotateCcw className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
                              )}
                            </button>
                          </div>
                        ))
                      )}
                    </SaPanel>
                  ) : null}
                </>
              ) : null}

              {currentFolder && !currentFolderActive ? (
                <SaPanel
                  title="Folder removed"
                  subtitle="Restore this folder to import OTT and Content Studio items into it again."
                >
                  <SaButton
                    label={restoringFolderId === currentFolder._id ? "Restoring…" : "Restore folder"}
                    onClick={() => restoreFolder(currentFolder._id)}
                    loading={restoringFolderId === currentFolder._id}
                  />
                </SaPanel>
              ) : null}

              {currentFolder && currentFolderActive && selectedProductCode ? (
                catalogLoading && !catalog.length ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" style={{ color: "var(--m-primary)" }} />
                  </div>
                ) : (
                  <TopicPathContentEditor
                    topicSubtitle={currentFolder.name}
                    items={folderItems}
                    ottImportCandidates={ottImportCandidates}
                    contentStudioImportCandidates={contentStudioImportCandidates}
                    onReorder={handleReorderContent}
                    onImport={handleImportContent}
                    onRemove={handleRemoveContent}
                    onPreview={handlePreviewContent}
                    importing={importing}
                    savingOrder={savingOrder}
                    loadError={catalogError}
                    onRetry={() => void reloadCatalog()}
                  />
                )
              ) : null}
            </>
          ) : (
            <>
              {renderSearch("Search products…")}
              <SaPanel
                title="Products"
                subtitle="Pick a product to design its folder structure — then open a folder to import OTT & Content Studio videos"
              >
                {productsError ? (
                  <LoadError message={productsError} onRetry={() => void loadBase()} />
                ) : !filteredProducts.length ? (
                  <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                    No products. Create a product in Modules → Products, then return here.
                  </p>
                ) : (
                  filteredProducts.map((group) =>
                    renderCardRow(
                      group.code,
                      <Layers className="h-5 w-5" style={{ color: "var(--m-primary)" }} />,
                      group.label,
                      productBrowseStatsSubtitle(group.folderCount, group.itemCount),
                      () => {
                        setSelectedProductCode(group.code);
                        setCurrentFolderId(null);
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

      <EduOTTVideoPlayerDialog
        open={Boolean(ottPreview.previewVideo)}
        onOpenChange={(open) => {
          if (!open) {
            ottPreview.closePreview();
            releaseRadixDialogLock();
          }
        }}
        video={ottPreview.previewVideo}
      />
      <OttStreamPlayerModal
        open={Boolean(ottPreview.streamPlayer)}
        onClose={() => {
          ottPreview.closePreview();
          releaseRadixDialogLock();
        }}
        title={ottPreview.streamPlayer?.title || "Preview"}
        playbackUrl={ottPreview.streamPlayer?.playbackUrl || ""}
      />
      <LearningPathItemActionsDialog
        row={docPreview}
        open={Boolean(docPreview)}
        onClose={() => {
          setDocPreview(null);
          releaseRadixDialogLock();
        }}
        ottAudience="admin"
      />
      <Dialog
        open={Boolean(youtubePreview)}
        onOpenChange={(open) => {
          if (!open) {
            setYoutubePreview(null);
            releaseRadixDialogLock();
          }
        }}
      >
        <DialogContent className="max-w-3xl overflow-hidden">
          <DialogHeader>
            <DialogTitle>{youtubePreview?.title || "Preview"}</DialogTitle>
          </DialogHeader>
          {youtubePreview && getYouTubeEmbedUrl(String(youtubePreview.fileUrl || "")) ? (
            <div className="space-y-3">
              <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
                <iframe
                  title={youtubePreview.title || "YouTube preview"}
                  src={
                    getYouTubeEmbedUrl(String(youtubePreview.fileUrl || ""))
                      ?.replace("youtube.com", "youtube-nocookie.com")
                      .concat("?rel=0&modestbranding=1&playsinline=1") || undefined
                  }
                  className="absolute inset-0 h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
              {youtubePreview.fileUrl ? (
                <a
                  href={String(youtubePreview.fileUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex text-sm font-semibold text-emerald-700 underline-offset-2 hover:underline"
                >
                  Open on YouTube
                </a>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No playable preview for this item.</p>
          )}
        </DialogContent>
      </Dialog>
    </SuperAdminPageShell>
  );
}
