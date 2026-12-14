import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaEmptyState, SaPanel } from '@/src/components/super-admin/premium-ui';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { TopicPathContentEditor } from '@/src/components/super-admin/TopicPathContentEditor';
import { OttCatalogPreviewModal } from '@/src/components/super-admin/OttCatalogPreviewModal';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { useOttCatalogPreview } from '@/src/hooks/useOttCatalogPreview';
import {
  createPathTopicFolder,
  deletePathTopicFolder,
  hydrateAllPathTopicFoldersCache,
  loadAllPathTopicFolders,
  peekAllPathTopicFoldersCache,
  reactivatePathTopicFolder,
  reorderPathTopicFolders,
  updatePathTopicFolder,
  type PathTopicFolder,
} from '@/src/lib/super-admin/path-topic-folders';
import {
  assignContentToTopic,
  reorderChannelContent,
  unassignContentFromTopicFolder,
} from '@/src/lib/super-admin/content';
import {
  catalogRowsForProduct,
  hydratePathsCatalogCache,
  isContentStudioPathRow,
  isOttCatalogRow,
  loadSuperAdminPathsCatalog,
  peekPathsCatalogCache,
} from '@/src/lib/super-admin/paths-catalog';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import {
  getYouTubeEmbedUrl,
  isDocumentContent,
  isOttVideoContent,
  isYoutubeContent,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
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
} from '@/src/lib/super-admin/paths-folder-tree';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { colors } from '@/src/theme';

type ProductGroup = {
  code: string;
  label: string;
  folderCount: number;
  itemCount: number;
};

function NavBack({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.backRow} onPress={onPress}>
      <Ionicons name="chevron-back" size={20} color={colors.navy} />
      <Text style={styles.backLabel}>{label}</Text>
    </Pressable>
  );
}

/** Super Admin Paths - folders + import from Viswam OTT & Content Studio. */
export function SuperAdminPathsManager() {
  const ottPreview = useOttCatalogPreview();
  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
    onOttContent: (item) => {
      void ottPreview.openPreview({
        _id: String(item._id || item.id || ''),
        title: item.title,
        fileUrl: item.fileUrl,
        fileUrls: item.fileUrls,
        streamVideoId: (item as { streamVideoId?: string }).streamVideoId,
        downloadUrl: (item as { downloadUrl?: string }).downloadUrl,
      });
    },
  });
  const [bootLoading, setBootLoading] = useState(() => !peekAllPathTopicFoldersCache()?.length);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [allFolders, setAllFolders] = useState<PathTopicFolder[]>(
    () => peekAllPathTopicFoldersCache() ?? [],
  );
  const foldersRequestRef = useRef(0);
  const catalogLoadedRef = useRef(Boolean(peekPathsCatalogCache()?.length));
  const initialLoadDoneRef = useRef(false);
  const lastFocusRefreshAtRef = useRef(0);
  const PATHS_FOCUS_REFRESH_MS = 90_000;
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [savingFolderOrder, setSavingFolderOrder] = useState(false);
  const [catalog, setCatalog] = useState<AdminLearningPathRow[]>(
    () => peekPathsCatalogCache() ?? [],
  );
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [restoringFolderId, setRestoringFolderId] = useState<string | null>(null);
  const [showRemovedFolders, setShowRemovedFolders] = useState(false);

  const activeAllFolders = useMemo(
    () => allFolders.filter((folder) => folder.isActive !== false),
    [allFolders],
  );

  const productStats = useMemo(() => {
    const map = new Map<string, { folderCount: number; itemCount: number }>();
    for (const product of products) {
      const stats = computeExactProductBrowseStats(activeAllFolders, catalog, product.code);
      map.set(product.code, {
        folderCount: stats.rootFolderCount,
        itemCount: stats.itemCount,
      });
    }
    return map;
  }, [activeAllFolders, catalog, products]);

  const [foldersError, setFoldersError] = useState('');
  // null = the read failed; folders already on screen stay, and the error says so
  const fetchFoldersOrNull = useCallback(
    () =>
      loadAllPathTopicFolders({ refresh: true }).then(
        (rows) => {
          setFoldersError('');
          return rows;
        },
        (err: unknown) => {
          setFoldersError(loadErrorMessage(err, 'folders'));
          return null;
        },
      ),
    [],
  );
  const reloadAllFolders = useCallback(async () => {
    const requestId = ++foldersRequestRef.current;
    const rows = await fetchFoldersOrNull();
    if (requestId !== foldersRequestRef.current || !rows) return rows;
    setAllFolders(rows);
    return rows;
  }, [fetchFoldersOrNull]);

  const reloadCatalog = useCallback(async (opts?: { silent?: boolean; refresh?: boolean }) => {
    if (!opts?.silent) setCatalogLoading(true);
    try {
      const { rows, errors } = await loadSuperAdminPathsCatalog({
        refresh: opts?.refresh,
      });
      setCatalog(rows);
      catalogLoadedRef.current = true;
      if (errors.length) {
        setMsg(
          errors.some((e) => e.toLowerCase().includes('invalid channel'))
            ? 'Could not load the content catalog. Restart the backend server.'
            : `Could not load some content: ${errors[0]}`,
        );
      }
    } finally {
      if (!opts?.silent) setCatalogLoading(false);
    }
  }, []);

  const loadBase = useCallback(async () => {
    const hasPeekFolders = Boolean(peekAllPathTopicFoldersCache()?.length);
    if (!hasPeekFolders) setBootLoading(true);

    void reloadCatalog({ silent: true });

    void hydrateAllPathTopicFoldersCache().then((rows) => {
      if (rows?.length) {
        setAllFolders(rows);
        setBootLoading(false);
      }
    });
    void hydratePathsCatalogCache().then((rows) => {
      if (rows?.length) {
        setCatalog(rows);
        catalogLoadedRef.current = true;
      }
    });

    if (hasPeekFolders) {
      setBootLoading(false);
      initialLoadDoneRef.current = true;
      void Promise.all([fetchProducts(), fetchFoldersOrNull()]).then(
        ([prods, folders]) => {
          setProducts(prods);
          foldersRequestRef.current += 1;
          if (folders) setAllFolders(folders);
        },
      );
      return;
    }

    const hydratedFolders = await hydrateAllPathTopicFoldersCache();
    if (hydratedFolders?.length) {
      setAllFolders(hydratedFolders);
      setBootLoading(false);
      initialLoadDoneRef.current = true;
      void Promise.all([fetchProducts(), fetchFoldersOrNull()]).then(
        ([prods, folders]) => {
          setProducts(prods);
          foldersRequestRef.current += 1;
          if (folders) setAllFolders(folders);
        },
      );
      return;
    }

    try {
      const [prods, loadedFolders] = await Promise.all([
        fetchProducts(),
        fetchFoldersOrNull(),
      ]);
      setProducts(prods);
      foldersRequestRef.current += 1;
      if (loadedFolders) setAllFolders(loadedFolders);
    } finally {
      setBootLoading(false);
    }
    initialLoadDoneRef.current = true;
  }, [reloadCatalog, fetchFoldersOrNull]);

  const productGroups = useMemo((): ProductGroup[] => {
    return products
      .map((p) => ({
        code: p.code,
        label: p.name || p.code,
        folderCount: productStats.get(p.code)?.folderCount ?? 0,
        itemCount: productStats.get(p.code)?.itemCount ?? 0,
      }))
      .sort((a, b) => {
        if (a.folderCount !== b.folderCount) return b.folderCount - a.folderCount;
        return a.label.localeCompare(b.label);
      });
  }, [products, productStats]);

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
      (row) => String(row.pathTopicFolderId || '') !== String(currentFolderId),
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

  const resetInteractionState = useCallback(() => {
    ottPreview.closePreview();
    closePreview();
    setImporting(false);
    setCreatingFolder(false);
    setSavingRename(false);
    setSavingOrder(false);
  }, [closePreview, ottPreview]);

  const handleImportContent = async (contentId: string) => {
    if (!selectedProductCode || !currentFolderId) return;
    if (!currentFolderActive) {
      setMsg('This folder was removed. Restore it or open an active folder to import content.');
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
        setMsg(res.message || 'Could not import video');
        return;
      }
      setMsg('Video added to this folder');
      await Promise.all([reloadCatalog({ refresh: true }), reloadAllFolders()]);
    } finally {
      setImporting(false);
    }
  };

  const handleRemoveContent = (contentId: string) => {
    resetInteractionState();
    Alert.alert(
      'Remove from folder',
      'Remove this video from the folder? It stays in OTT / Content Studio.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                const res = await unassignContentFromTopicFolder(contentId);
                if (!res.ok) {
                  setMsg(res.message || 'Could not remove video');
                  return;
                }
                setMsg('Video removed from folder');
                await Promise.all([reloadCatalog({ refresh: true }), reloadAllFolders()]);
              } finally {
                resetInteractionState();
              }
            })();
          },
        },
      ],
    );
  };

  const handleReorderContent = async (orderedIds: string[]): Promise<boolean> => {
    setSavingOrder(true);
    try {
      const res = await reorderChannelContent(orderedIds);
      if (!res.ok) {
        setMsg(res.message || 'Could not save order');
        return false;
      }
      await reloadCatalog({ refresh: true });
      return true;
    } finally {
      setSavingOrder(false);
    }
  };

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useFocusEffect(
    useCallback(() => {
      if (!initialLoadDoneRef.current) return;
      if (Date.now() - lastFocusRefreshAtRef.current < PATHS_FOCUS_REFRESH_MS) return;
      lastFocusRefreshAtRef.current = Date.now();
      void reloadAllFolders();
      if (!selectedProductCode) return;
      void reloadCatalog({ silent: catalogLoadedRef.current, refresh: true });
    }, [selectedProductCode, reloadCatalog, reloadAllFolders]),
  );

  const handlePreviewContent = (item: AdminLearningPathRow) => {
    if (isYoutubeContent(item)) {
      openLearningPathItem(normalizeLearningPathItem(item));
      return;
    }
    if (isOttVideoContent(item) || String(item.contentChannel || '').toLowerCase() === 'ott') {
      void ottPreview.openPreview({
        _id: item._id,
        title: item.title,
        fileUrl: item.fileUrl,
        fileUrls: item.fileUrls,
        streamVideoId: item.streamVideoId,
        downloadUrl: item.downloadUrl,
      });
      return;
    }
    const embed = getYouTubeEmbedUrl(String(item.fileUrl || ''));
    if (embed) {
      openLearningPathItem(normalizeLearningPathItem(item));
      return;
    }
    if (isDocumentContent(normalizeLearningPathItem(item))) {
      openLearningPathItem(normalizeLearningPathItem(item));
      return;
    }
    setMsg('No preview available for this item');
  };

  const goProducts = () => {
    setSelectedProductCode(null);
    setCurrentFolderId(null);
    setShowNewFolder(false);
    setNewFolderName('');
    setEditingFolderId(null);
    setEditingFolderName('');
    setQuery('');
  };

  const goBackFolder = () => {
    if (currentFolder) {
      setCurrentFolderId(folderParentId(currentFolder));
    } else {
      goProducts();
      return;
    }
    setShowNewFolder(false);
    setNewFolderName('');
    setEditingFolderId(null);
    setEditingFolderName('');
    setQuery('');
  };

  const openFolder = (folderId: string) => {
    const folder = folderById(productFolders, folderId);
    if (folder?.isActive === false) {
      setMsg('This folder was removed. Restore it from the list below, then open it again.');
      return;
    }
    setCurrentFolderId(folderId);
    setShowNewFolder(false);
    setNewFolderName('');
    setEditingFolderId(null);
    setEditingFolderName('');
    setQuery('');
  };

  const restoreFolder = (folderId: string) => {
    void (async () => {
      setRestoringFolderId(folderId);
      const res = await reactivatePathTopicFolder(folderId);
      setRestoringFolderId(null);
      if (!res.ok) {
        setMsg(res.message || 'Could not restore folder');
        return;
      }
      setMsg('Folder restored - re-import videos if they were removed from this folder');
      await reloadAllFolders();
    })();
  };

  const startRenameFolder = (folder: PathTopicFolder) => {
    setEditingFolderId(folder._id);
    setEditingFolderName(folder.name);
  };

  const cancelRenameFolder = () => {
    setEditingFolderId(null);
    setEditingFolderName('');
  };

  const saveRenameFolder = async () => {
    if (!editingFolderId) return;
    const name = editingFolderName.trim();
    if (!name) {
      setMsg('Enter a folder name');
      return;
    }
    setSavingRename(true);
    const res = await updatePathTopicFolder(editingFolderId, { name });
    setSavingRename(false);
    if (!res.ok) {
      setMsg(res.message || 'Could not rename folder');
      return;
    }
    setMsg('Folder renamed');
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
      setMsg(res.message || 'Could not save folder order');
      await reloadAllFolders();
      return;
    }
    setMsg('Folder order saved');
  };

  const createFolder = async () => {
    if (!selectedProductCode) return;
    const name = newFolderName.trim();
    if (!name) {
      setMsg('Enter a folder name');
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
        setMsg(res.message || 'Could not create folder');
        return;
      }
      setMsg(currentFolderId ? 'Subfolder created' : 'Folder created');
      setNewFolderName('');
      setShowNewFolder(false);
      await reloadAllFolders();
    } finally {
      setCreatingFolder(false);
    }
  };

  const removeFolder = (folderId: string) => {
    resetInteractionState();
    const deletedFolder = folderById(productFolders, folderId);
    const parentAfterDelete =
      currentFolderId === folderId
        ? deletedFolder
          ? folderParentId(deletedFolder)
          : null
        : currentFolderId;
    Alert.alert('Delete folder', 'Videos assigned to it will become unassigned.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              const res = await deletePathTopicFolder(folderId);
              if (!res.ok) {
                setMsg(res.message || 'Could not delete folder');
                return;
              }
              setMsg('Folder deleted');
              if (currentFolderId === folderId) {
                setCurrentFolderId(parentAfterDelete);
                setShowNewFolder(false);
                setNewFolderName('');
                setEditingFolderId(null);
                setEditingFolderName('');
              }
              await Promise.all([reloadAllFolders(), reloadCatalog({ refresh: true })]);
            } finally {
              resetInteractionState();
            }
          })();
        },
      },
    ]);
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
    ? folderById(productFolders, folderParentId(currentFolder))?.name || selectedProductGroup?.label || 'Back'
    : selectedProductGroup?.label || 'All products';

  const shellTitle = currentFolder?.name || selectedProductGroup?.label || 'Paths';

  const shellSubtitle = currentFolder
    ? `${selectedProductGroup?.label || ''} · ${folderSubtitle(
        currentFolder._id,
        productFolders,
        countItemsInFolderTree(catalogItemsInProductFolders, productFolders, currentFolder._id),
      )} · import Viswam OTT & Content Studio videos below`
    : selectedProductGroup
      ? `${activeChildFolders.length} folder${activeChildFolders.length === 1 ? '' : 's'} at this level · open a folder to import videos`
      : 'Choose a product, then create topic folders for its learning path';

  const msgIsError =
    msg.includes('fail') ||
    msg.includes('Could not') ||
    msg.includes('Pick a') ||
    msg.includes('already exists') ||
    msg.includes('Enter a') ||
    msg.includes('No preview');

  if (bootLoading) return <LoadingView label="Loading paths…" />;

  return (
    <SuperAdminPageShell
      title={shellTitle}
      subtitle={shellSubtitle}
      badge="Super Admin"
      logoSize="xl"
    >
      <View style={styles.wrap}>
        <SaMessage text={msg} type={msgIsError ? 'error' : 'ok'} />

        {selectedProductGroup ? (
          <>
            <NavBack label={currentFolder ? backLabel : 'All products'} onPress={goBackFolder} />
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search folders…"
              placeholderTextColor={colors.textMuted}
            />

            {showNewFolder ? (
              <SaPanel
                title={currentFolder ? 'New subfolder' : 'New folder'}
                subtitle="Type any name you want - e.g. Unit 1, Week 2, Introduction"
              >
                <TextInput
                  style={styles.search}
                  value={newFolderName}
                  onChangeText={setNewFolderName}
                  placeholder="Your custom topic name"
                  placeholderTextColor={colors.textMuted}
                />
                <SaButton
                  label={creatingFolder ? 'Creating…' : currentFolder ? 'Create subfolder' : 'Create folder'}
                  onPress={() => void createFolder()}
                  loading={creatingFolder}
                  disabled={!newFolderName.trim()}
                />
                <SaButton label="Cancel" variant="outline" onPress={() => setShowNewFolder(false)} />
              </SaPanel>
            ) : (
              <SaButton
                label={currentFolder ? 'Add subfolder' : 'Add folder'}
                onPress={() => setShowNewFolder(true)}
              />
            )}

            <SaPanel
              title={`Folders (${filteredChildFolders.length})`}
              subtitle={
                currentFolder
                  ? 'Open a subfolder or go back to add folders at another level'
                  : 'Create folders with any names - teachers and students will see this structure'
              }
            >
              {!filteredChildFolders.length && foldersError ? (
                <LoadErrorView message={foldersError} onRetry={() => void reloadAllFolders()} />
              ) : selectedProductGroup && allFolders.length === 0 ? (
                <ActivityIndicator color={colors.navy} style={styles.loader} />
              ) : !filteredChildFolders.length ? (
                <SaEmptyState
                  title={currentFolder ? 'No subfolders yet' : removedChildFolders.length > 0 ? 'No active folders' : 'No folders yet'}
                  description={
                    currentFolder
                      ? 'Tap Add subfolder to create one.'
                      : removedChildFolders.length > 0
                        ? 'Tap "Add folder" to create one, or show removed folders below to restore.'
                        : 'Tap "Add folder" and name your first topic.'
                  }
                />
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
                    <View key={folder._id} style={styles.folderRow}>
                      {isEditing ? (
                        <View style={styles.editBlock}>
                          <TextInput
                            style={styles.search}
                            value={editingFolderName}
                            onChangeText={setEditingFolderName}
                            autoFocus
                          />
                          <View style={styles.rowBtns}>
                            <SaButton
                              label={savingRename ? 'Saving…' : 'Save name'}
                              onPress={() => void saveRenameFolder()}
                              loading={savingRename}
                              disabled={!editingFolderName.trim()}
                            />
                            <SaButton label="Cancel" variant="outline" onPress={cancelRenameFolder} />
                          </View>
                        </View>
                      ) : (
                        <Pressable
                          style={[styles.cardRow, styles.folderCard]}
                          onPress={() => openFolder(folder._id)}
                        >
                          <View style={styles.cardIcon}>
                            <Ionicons name="folder-open-outline" size={22} color={colors.emerald} />
                          </View>
                          <View style={styles.cardBody}>
                            <Text style={styles.cardTitle}>{folder.name}</Text>
                            <Text style={styles.cardSub}>{subtitle}</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                        </Pressable>
                      )}
                      {!isEditing ? (
                        <View style={styles.rowBtns}>
                          <SaButton
                            label="Move up"
                            variant="outline"
                            onPress={() => void moveFolder(folder._id, -1)}
                            disabled={savingFolderOrder || folderIndex <= 0}
                          />
                          <SaButton
                            label="Move down"
                            variant="outline"
                            onPress={() => void moveFolder(folder._id, 1)}
                            disabled={savingFolderOrder || folderIndex === activeChildFolders.length - 1}
                          />
                          <SaButton label="Rename" variant="outline" onPress={() => startRenameFolder(folder)} />
                          <SaButton label="Delete" variant="outline" onPress={() => removeFolder(folder._id)} />
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </SaPanel>

            {removedChildFolders.length > 0 ? (
              <>
                <SaButton
                  label={
                    showRemovedFolders
                      ? 'Hide removed folders'
                      : `Show ${removedChildFolders.length} removed folder${removedChildFolders.length === 1 ? '' : 's'}`
                  }
                  variant="outline"
                  onPress={() => setShowRemovedFolders((open) => !open)}
                />
                {showRemovedFolders ? (
                  <SaPanel
                    title={`Removed (${filteredRemovedFolders.length})`}
                    subtitle="Hidden from teachers and students"
                  >
                    {filteredRemovedFolders.map((folder) => (
                      <View key={folder._id} style={styles.folderRow}>
                        <View style={[styles.cardRow, styles.folderCard]}>
                          <View style={[styles.cardIcon, styles.cardIconRemoved]}>
                            <Ionicons name="folder-open-outline" size={22} color={colors.textMuted} />
                          </View>
                          <View style={styles.cardBody}>
                            <Text style={[styles.cardTitle, { color: colors.textMuted }]}>{folder.name}</Text>
                          </View>
                        </View>
                        <View style={styles.rowBtns}>
                          <SaButton
                            label={restoringFolderId === folder._id ? 'Restoring…' : 'Restore'}
                            onPress={() => restoreFolder(folder._id)}
                            loading={restoringFolderId === folder._id}
                          />
                        </View>
                      </View>
                    ))}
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
                  label={restoringFolderId === currentFolder._id ? 'Restoring…' : 'Restore folder'}
                  onPress={() => restoreFolder(currentFolder._id)}
                  loading={restoringFolderId === currentFolder._id}
                />
              </SaPanel>
            ) : null}

            {currentFolder && currentFolderActive && selectedProductCode ? (
              catalogLoading && !catalog.length ? (
                <ActivityIndicator color={colors.navy} style={styles.loader} />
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
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search products…"
              placeholderTextColor={colors.textMuted}
            />
            <SaPanel
              title="Products"
              subtitle="Pick a product to design its folder structure - open a folder to import OTT & Content Studio videos"
            >
              {!filteredProducts.length ? (
                <SaEmptyState
                  title="No products"
                  description="Create a product in Products module, then return here to build paths."
                />
              ) : (
                filteredProducts.map((group) => (
                  <Pressable
                    key={group.code}
                    style={styles.cardRow}
                    onPress={() => {
                      setSelectedProductCode(group.code);
                      setCurrentFolderId(null);
                      setQuery('');
                    }}
                  >
                    <View style={styles.cardIcon}>
                      <Ionicons name="layers-outline" size={22} color={colors.navy} />
                    </View>
                    <View style={styles.cardBody}>
                      <Text style={styles.cardTitle}>{group.label}</Text>
                      <Text style={styles.cardSub}>
                        {productBrowseStatsSubtitle(group.folderCount, group.itemCount)}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                  </Pressable>
                ))
              )}
            </SaPanel>
          </>
        )}
      </View>

      <OttCatalogPreviewModal
        visible={ottPreview.previewShellVisible}
        title={ottPreview.previewTitle}
        loading={ottPreview.previewLoading}
        error={ottPreview.previewError}
        mode={ottPreview.previewMode}
        url={ottPreview.previewUrl}
        stream={ottPreview.streamPreview}
        onClose={ottPreview.closePreview}
      />
      <LearningPathPreviewModal
        preview={preview}
        loading={previewLoading}
        landscapePending={landscapePending}
        onClose={closePreview}
      />
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xl,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: spacing.sm,
  },
  backLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.navy,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,168,107,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted },
  folderRow: { gap: 8, marginBottom: 4 },
  folderCard: { flex: 1, borderBottomWidth: 0 },
  folderRemoved: { opacity: 0.75 },
  cardIconRemoved: { backgroundColor: 'rgba(192,57,43,0.1)' },
  editBlock: { gap: 8, marginBottom: spacing.sm },
  rowBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  loader: { marginVertical: spacing.md },
});
