import { useCallback, useEffect, useMemo, useState } from 'react';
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
  fetchPathTopicFolders,
  reactivatePathTopicFolder,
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
  isContentStudioPathRow,
  isOttCatalogRow,
  loadSuperAdminPathsCatalog,
  rowAssignedToFolder,
} from '@/src/lib/super-admin/paths-catalog';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import {
  getYouTubeEmbedUrl,
  isOttVideoContent,
  isYoutubeContent,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import {
  childFolders,
  countRootFoldersForProductExact,
  folderById,
  folderParentId,
  folderStructureSubtitle,
} from '@/src/lib/super-admin/paths-folder-tree';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { colors } from '@/src/theme';

type ProductGroup = {
  code: string;
  label: string;
  folderCount: number;
};

function NavBack({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.backRow} onPress={onPress}>
      <Ionicons name="chevron-back" size={20} color={colors.navy} />
      <Text style={styles.backLabel}>{label}</Text>
    </Pressable>
  );
}

/** Super Admin Paths — folders + import from Viswam OTT & Content Studio. */
export function SuperAdminPathsManager() {
  const ottPreview = useOttCatalogPreview();
  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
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
  const [bootLoading, setBootLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [folders, setFolders] = useState<PathTopicFolder[]>([]);
  const [allFolders, setAllFolders] = useState<PathTopicFolder[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [catalog, setCatalog] = useState<AdminLearningPathRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [restoringFolderId, setRestoringFolderId] = useState<string | null>(null);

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

  const reloadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      setCatalog(await loadSuperAdminPathsCatalog());
    } finally {
      setCatalogLoading(false);
    }
  }, []);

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
    () =>
      selectedProductCode
        ? catalogRowsForProduct(catalog, selectedProductCode, selectedProductGroup?.label)
        : [],
    [catalog, selectedProductCode, selectedProductGroup?.label],
  );

  const folderItems = useMemo(() => {
    if (!currentFolderId) return [];
    return productCatalog.filter((row) => rowAssignedToFolder(row, currentFolderId));
  }, [productCatalog, currentFolderId]);

  const importCandidates = useMemo(() => {
    if (!currentFolderId) return [];
    return productCatalog.filter((row) => !rowAssignedToFolder(row, currentFolderId));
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
    setFoldersLoading(false);
  }, [closePreview, ottPreview]);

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
        setMsg(res.message || 'Could not import video');
        return;
      }
      setMsg('Video added to this folder');
      await reloadCatalog();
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
                await reloadCatalog();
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
      await reloadCatalog();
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
      if (!selectedProductCode) return;
      void Promise.all([reloadFolders(selectedProductCode), reloadCatalog()]);
    }, [selectedProductCode, reloadCatalog, reloadFolders]),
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
    const folder = folderById(folders, folderId);
    if (folder?.isActive === false) {
      setMsg('This folder was removed. Tap Restore to use it again.');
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
      setMsg('Folder restored — re-import videos if they were removed from this folder');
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
      const [productFolders, all] = await Promise.all([
        reloadFolders(selectedProductCode),
        reloadFolders(),
      ]);
      setFolders(productFolders);
      setAllFolders(all);
    } finally {
      setCreatingFolder(false);
    }
  };

  const removeFolder = (folderId: string) => {
    resetInteractionState();
    const parentAfterDelete =
      currentFolderId === folderId
        ? folderParentId(folderById(folders, folderId) || { parentFolderId: null })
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
    if (!q) return visibleChildFolders;
    return visibleChildFolders.filter((folder) => folder.name.toLowerCase().includes(q));
  }, [visibleChildFolders, q]);

  const backLabel = currentFolder
    ? folderById(folders, folderParentId(currentFolder))?.name || selectedProductGroup?.label || 'Back'
    : selectedProductGroup?.label || 'All products';

  const shellTitle = currentFolder?.name || selectedProductGroup?.label || 'Paths';

  const shellSubtitle = currentFolder
    ? `${selectedProductGroup?.label || ''} · ${folderStructureSubtitle(currentFolder._id, folders)} · import Viswam OTT & Content Studio videos below`
    : selectedProductGroup
      ? `${visibleChildFolders.length} folder${visibleChildFolders.length === 1 ? '' : 's'} at this level · open a folder to import videos`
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
                subtitle="Type any name you want — e.g. Unit 1, Week 2, Introduction"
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
                  : 'Create folders with any names — teachers and students will see this structure'
              }
            >
              {foldersLoading ? (
                <ActivityIndicator color={colors.navy} style={styles.loader} />
              ) : !filteredChildFolders.length ? (
                <SaEmptyState
                  title={currentFolder ? 'No subfolders yet' : 'No folders yet'}
                  description={
                    currentFolder
                      ? 'Tap Add subfolder to create one.'
                      : 'Tap "Add folder" and name your first topic.'
                  }
                />
              ) : (
                filteredChildFolders.map((folder) => {
                  const subtitle = folderStructureSubtitle(folder._id, folders);
                  const isEditing = editingFolderId === folder._id;
                  const isRemoved = folder.isActive === false;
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
                          style={[styles.cardRow, styles.folderCard, isRemoved ? styles.folderRemoved : null]}
                          onPress={() => openFolder(folder._id)}
                        >
                          <View style={[styles.cardIcon, isRemoved ? styles.cardIconRemoved : null]}>
                            <Ionicons
                              name="folder-open-outline"
                              size={22}
                              color={isRemoved ? colors.danger : colors.emerald}
                            />
                          </View>
                          <View style={styles.cardBody}>
                            <Text style={styles.cardTitle}>
                              {folder.name}
                              {isRemoved ? ' · Removed' : ''}
                            </Text>
                            <Text style={styles.cardSub}>
                              {isRemoved
                                ? 'Hidden from teachers and students — restore to use again'
                                : subtitle}
                            </Text>
                          </View>
                          {!isRemoved ? (
                            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                          ) : null}
                        </Pressable>
                      )}
                      {!isEditing ? (
                        <View style={styles.rowBtns}>
                          {isRemoved ? (
                            <SaButton
                              label={restoringFolderId === folder._id ? 'Restoring…' : 'Restore'}
                              onPress={() => restoreFolder(folder._id)}
                              loading={restoringFolderId === folder._id}
                            />
                          ) : (
                            <>
                              <SaButton label="Rename" variant="outline" onPress={() => startRenameFolder(folder)} />
                              <SaButton label="Delete" variant="outline" onPress={() => removeFolder(folder._id)} />
                            </>
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </SaPanel>

            {currentFolder && selectedProductCode ? (
              catalogLoading && !catalog.length ? (
                <ActivityIndicator color={colors.navy} style={styles.loader} />
              ) : (
                <>
                  {!catalogLoading && productCatalog.length === 0 ? (
                    <SaPanel
                      title="No videos for this product yet"
                      subtitle="Upload in OTT Studio or Content Studio first, then return here to import into this folder."
                    >
                      <SaButton
                        label="Reload catalog"
                        variant="outline"
                        onPress={() => void reloadCatalog()}
                      />
                    </SaPanel>
                  ) : null}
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
                </>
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
              subtitle="Pick a product to design its folder structure — open a folder to import OTT & Content Studio videos"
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
                        {group.folderCount
                          ? `${group.folderCount} folder${group.folderCount === 1 ? '' : 's'}`
                          : 'No folders yet'}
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
