import { useCallback, useEffect, useMemo, useState } from "react";
import {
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
  isOttVideoContent,
  isYoutubeContent,
} from "@/lib/learning-path-content";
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
  countRootFoldersForProductExact,
  folderById,
  folderParentId,
  folderStructureSubtitle,
} from "@/lib/super-admin/paths-folder-tree";
import { nativeConfirm, releaseRadixDialogLock } from "@/lib/radix-dialog-lock";

type ProductGroup = {
  code: string;
  label: string;
  folderCount: number;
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
  const [folders, setFolders] = useState<PathTopicFolder[]>([]);
  const [allFolders, setAllFolders] = useState<PathTopicFolder[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [catalog, setCatalog] = useState<LearningPathContentRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [restoringFolderId, setRestoringFolderId] = useState<string | null>(null);
  const [youtubePreview, setYoutubePreview] = useState<LearningPathContentRow | null>(null);

  const activeAllFolders = useMemo(
    () => allFolders.filter((folder) => folder.isActive !== false),
    [allFolders],
  );

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products) {
      map.set(product.code, countRootFoldersForProductExact(activeAllFolders, product.code));
    }
    return map;
  }, [activeAllFolders, products]);

  const productGroups = useMemo((): ProductGroup[] => {
    return products
      .map((p) => ({
        code: p.code,
        label: p.name || p.code,
        folderCount: folderCounts.get(p.code) ?? 0,
      }))
      .sort((a, b) => {
        if (a.folderCount !== b.folderCount) return b.folderCount - a.folderCount;
        return a.label.localeCompare(b.label);
      });
  }, [products, folderCounts]);

  const selectedProductGroup = useMemo(
    () => productGroups.find((g) => g.code === selectedProductCode) ?? null,
    [productGroups, selectedProductCode],
  );

  const currentFolder = useMemo(
    () => folderById(folders, currentFolderId),
    [folders, currentFolderId],
  );

  const visibleChildFolders = useMemo(
    () => childFolders(folders, currentFolderId),
    [folders, currentFolderId],
  );

  const resetInteractionState = useCallback(() => {
    ottPreview.closePreview();
    setYoutubePreview(null);
    setImporting(false);
    setCreatingFolder(false);
    setSavingRename(false);
    setSavingOrder(false);
    setFoldersLoading(false);
    releaseRadixDialogLock();
  }, [ottPreview]);

  const reloadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      setCatalog(await loadSuperAdminPathsCatalog());
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const reloadFolders = useCallback(async (productCode?: string | null) => {
    const rows = await fetchPathTopicFolders(productCode || undefined, { includeInactive: true });
    if (productCode) setFolders(rows);
    else setAllFolders(rows);
    return rows;
  }, []);

  const loadBase = useCallback(async () => {
    setBootLoading(true);
    try {
      const [prods, loadedFolders] = await Promise.all([
        fetchProducts(),
        fetchPathTopicFolders(undefined, { includeInactive: true }),
      ]);
      setProducts(prods);
      setAllFolders(loadedFolders);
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
      setFolders([]);
      setCatalog([]);
      return;
    }
    setFoldersLoading(true);
    void Promise.all([reloadFolders(selectedProductCode), reloadCatalog()]).finally(() =>
      setFoldersLoading(false),
    );
  }, [selectedProductCode, reloadFolders, reloadCatalog]);

  const productCatalog = useMemo(
    () => (selectedProductCode ? catalogRowsForProduct(catalog, selectedProductCode) : []),
    [catalog, selectedProductCode],
  );

  const folderItems = useMemo(() => {
    if (!currentFolderId) return [];
    return productCatalog.filter(
      (row) => String(row.pathTopicFolderId || "") === String(currentFolderId),
    );
  }, [productCatalog, currentFolderId]);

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
      await reloadCatalog();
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
        await reloadCatalog();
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
      });
      return;
    }
    const embed = getYouTubeEmbedUrl(String(item.fileUrl || ""));
    if (embed) {
      setYoutubePreview(item);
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
    const folder = folderById(folders, folderId);
    if (folder?.isActive === false) {
      setMsg("This folder was removed. Tap Restore to use it again.");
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
      const [productFolders, all] = await Promise.all([
        reloadFolders(selectedProductCode),
        reloadFolders(),
      ]);
      setFolders(productFolders);
      setAllFolders(all);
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
    const [productFolders, all] = await Promise.all([
      reloadFolders(selectedProductCode),
      reloadFolders(),
    ]);
    setFolders(productFolders);
    setAllFolders(all);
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
      const [productFolders, all] = await Promise.all([
        reloadFolders(selectedProductCode),
        reloadFolders(),
      ]);
      setFolders(productFolders);
      setAllFolders(all);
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
        ? folderParentId(folderById(folders, folderId) || { parentFolderId: null })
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
        const [productFolders, all] = await Promise.all([
          reloadFolders(selectedProductCode),
          reloadFolders(),
        ]);
        setFolders(productFolders);
        setAllFolders(all);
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
    if (!q) return visibleChildFolders;
    return visibleChildFolders.filter((folder) => folder.name.toLowerCase().includes(q));
  }, [visibleChildFolders, q]);

  const backLabel = currentFolder
    ? folderById(folders, folderParentId(currentFolder))?.name || selectedProductGroup?.label || "Back"
    : selectedProductGroup?.label || "All products";

  const shellTitle = currentFolder?.name || selectedProductGroup?.label || "Paths";

  const shellSubtitle = currentFolder
    ? `${selectedProductGroup?.label || ""} · ${folderStructureSubtitle(currentFolder._id, folders)} · import Viswam OTT & Content Studio videos below`
    : selectedProductGroup
      ? (() => {
          const activeCount = visibleChildFolders.filter((folder) => folder.isActive !== false).length;
          const removedCount = visibleChildFolders.filter((folder) => folder.isActive === false).length;
          if (activeCount === 0 && removedCount > 0) {
            return `${removedCount} removed folder${removedCount === 1 ? "" : "s"} — tap Restore to show them in My Programs again`;
          }
          const parts = [`${activeCount} folder${activeCount === 1 ? "" : "s"} at this level`];
          if (removedCount > 0) parts.push(`${removedCount} removed`);
          return `${parts.join(" · ")} · open a folder to import videos`;
        })()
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
                {foldersLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin" style={{ color: "var(--m-primary)" }} />
                  </div>
                ) : !filteredChildFolders.length ? (
                  <p className="py-8 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                    {currentFolder
                      ? "No subfolders yet. Tap Add subfolder to create one."
                      : 'No folders yet. Tap "Add folder" and name your first topic.'}
                  </p>
                ) : (
                  filteredChildFolders.map((folder) => {
                    const subtitle = folderStructureSubtitle(folder._id, folders);
                    const isEditing = editingFolderId === folder._id;
                    const isRemoved = folder.isActive === false;
                    return (
                      <div
                        key={folder._id}
                        className="flex items-center gap-2 border-b py-2 last:border-b-0"
                        style={{
                          borderColor: "var(--m-border)",
                          opacity: isRemoved ? 0.72 : 1,
                        }}
                      >
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                          style={{
                            background: isRemoved ? "rgba(192,57,43,0.08)" : "rgba(0,168,107,0.1)",
                          }}
                        >
                          <FolderOpen
                            className="h-5 w-5"
                            style={{ color: isRemoved ? "#C0392B" : "var(--m-accent)" }}
                          />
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
                              <div className="flex items-center gap-2 truncate text-base font-bold" style={{ color: "var(--m-text)" }}>
                                <span className="truncate">{folder.name}</span>
                                {isRemoved ? (
                                  <span
                                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                                    style={{ background: "rgba(192,57,43,0.12)", color: "#C0392B" }}
                                  >
                                    Removed
                                  </span>
                                ) : null}
                              </div>
                              <div className="truncate text-sm" style={{ color: "var(--m-text-muted)" }}>
                                {isRemoved
                                  ? "Hidden from teachers and students — restore to use again"
                                  : subtitle}
                              </div>
                            </button>
                          )}
                        </div>
                        {!isEditing ? (
                          <div className="flex shrink-0 items-center gap-1">
                            {isRemoved ? (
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
                            ) : (
                              <>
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
                              </>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </SaPanel>

              {currentFolder && selectedProductCode ? (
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
                      group.folderCount
                        ? `${group.folderCount} folder${group.folderCount === 1 ? "" : "s"}`
                        : "No folders yet",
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
      <Dialog
        open={Boolean(youtubePreview)}
        onOpenChange={(open) => {
          if (!open) {
            setYoutubePreview(null);
            releaseRadixDialogLock();
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{youtubePreview?.title || "Preview"}</DialogTitle>
          </DialogHeader>
          {youtubePreview && getYouTubeEmbedUrl(String(youtubePreview.fileUrl || "")) ? (
            <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
              <iframe
                title={youtubePreview.title || "YouTube preview"}
                src={`${getYouTubeEmbedUrl(String(youtubePreview.fileUrl || ""))}?rel=0`}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No playable preview for this item.</p>
          )}
        </DialogContent>
      </Dialog>
    </SuperAdminPageShell>
  );
}
