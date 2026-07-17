import { useCallback, useEffect, useMemo, useRef, useState, memo, startTransition } from 'react';
import { BackHandler, FlatList, InteractionManager, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { PathsOttVideoDetail } from '@/src/components/learning-paths/PathsOttVideoDetail';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import {
  adminLearningPathSubjectName,
  groupLearningPathsByClass,
  groupLearningPathsByChapter,
  groupLearningPathsByProduct,
  groupLearningPathsBySubject,
  learningPathSegmentGrouping,
  splitSubjectContentByChapter,
  type AdminLearningPathRow,
  type LearningPathTopicGroup,
  type AdminProductAssignment,
} from '@/src/lib/admin-api';
import { sortLearningPathContentRows, sortProductsByCatalogOrder } from '@/src/lib/catalog-order';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  learningPathContentDisplayKind,
  learningPathContentTypeLabel,
  normalizeLearningPathItem,
  type LearningPathContentDisplayKind,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import {
  findTopicKeyForRow,
  fetchStreamingLearningPathProducts,
  hydrateStreamingLearningPathCatalog,
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathCatalog,
  resolvePathRowProductCode,
} from '@/src/lib/learning-paths-catalog';
import {
  hydrateLicensedPathTopicFolders,
  loadLicensedPathTopicFolders,
  peekLicensedPathTopicFolders,
  type LicensedPathTopicFolder,
} from '@/src/lib/path-topic-folders';
import { scopeFilterProductBrowse, filterBrowseProductGroups } from '@/src/lib/paths-browse-scope';
import type { TeacherProductScope } from '@/src/lib/teacher-api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import {
  childFolders,
  countItemsInFolderTree,
  countItemsInProductFolders,
  folderById,
  folderParentId,
  folderSubtitle,
  foldersForBrowseProduct,
  foldersForCatalogProduct,
  itemsAssignedToProductFolders,
  productBrowseStatsSubtitle,
} from '@/src/lib/super-admin/paths-folder-tree';
import {
  matchPlatformProduct,
  findProductGroupByCatalogCode,
  productCodesMatchCatalog,
  resolveProductGroupCatalogCode,
} from '@/src/lib/product-catalog';
import { MY_CLASSES_LABEL, type PathsAudience } from '@/src/lib/paths-navigation';
import {
  markPathsCatalogFresh,
  pathsCatalogIsFresh,
} from '@/src/lib/paths-catalog-freshness';
import { type OttAudience } from '@/src/lib/ott-api';
import { useAuth } from '@/src/lib/auth';
import {
  isAbacusProductRef,
  filterOutAbacusLearningPathRows,
  filterOutAbacusProducts,
  schoolHasAbacusProduct,
  abacusPathBrowseRows,
} from '@/src/lib/school-abacus';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import {
  STREAMING_BG,
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  audience?: PathsAudience;
  /** My Classes tab — always reopen at programs list. */
  resetOnFocus?: boolean;
  /** Opened from Home stack — back at root returns to dashboard. */
  fromHomeStack?: boolean;
};

function toLearningItem(row: AdminLearningPathRow): LearningPathItem {
  return normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
}

const CONTENT_KIND_ICONS: Record<LearningPathContentDisplayKind, keyof typeof Ionicons.glyphMap> = {
  ott: 'download-outline',
  video: 'play-circle-outline',
  spreadsheet: 'grid-outline',
  pdf: 'document-text-outline',
  document: 'document-text-outline',
  content: 'layers-outline',
};

function itemMeta(row: AdminLearningPathRow): { icon: keyof typeof Ionicons.glyphMap; label: string } {
  const learningItem = toLearningItem(row);
  const subject = adminLearningPathSubjectName(row);
  const kind = learningPathContentDisplayKind(learningItem);
  const typeLabel = learningPathContentTypeLabel(learningItem);

  if (kind !== 'content') {
    const tapHint =
      kind === 'ott'
        ? 'tap to download'
        : kind === 'video'
          ? 'tap to play'
          : 'tap to open';
    return {
      icon: CONTENT_KIND_ICONS[kind],
      label: subject ? `${subject} · ${typeLabel}` : `${typeLabel} · ${tapHint}`,
    };
  }

  const classNum = row.classNumber ? `Class ${row.classNumber}` : '';
  return {
    icon: 'layers-outline',
    label: [classNum, subject].filter(Boolean).join(' · ') || typeLabel,
  };
}

function ottAudience(audience: PathsAudience): OttAudience {
  if (audience === 'teacher') return 'teacher';
  if (audience === 'admin') return 'admin';
  return 'student';
}

function pathsFolderRole(audience: PathsAudience): 'admin' | 'teacher' | 'student' | null {
  if (audience === 'admin') return 'admin';
  if (audience === 'teacher') return 'teacher';
  if (audience === 'student') return 'student';
  return null;
}

type ProductGroup = ReturnType<typeof groupLearningPathsByProduct>[number] & {
  classCount?: number;
  usesFolders?: boolean;
  productFolders?: LicensedPathTopicFolder[];
  folderCount?: number;
  itemCount?: number;
};

function findProductGroupForRow(
  row: AdminLearningPathRow,
  groups: ProductGroup[],
): { code: string; group: ProductGroup | null } {
  const rowCode = resolvePathRowProductCode(row);
  const subjectName =
    typeof row.subject === 'object' ? row.subject?.name : undefined;
  if (rowCode) {
    const byCode = findProductGroupByCatalogCode(rowCode, groups, subjectName);
    if (byCode) return { code: byCode.code, group: byCode };
  }
  const containing = groups.find((g) => g.items.some((item) => String(item._id) === String(row._id)));
  if (containing) return { code: containing.code, group: containing };
  return { code: rowCode, group: null };
}

const LIST_PERF = {
  removeClippedSubviews: true,
  maxToRenderPerBatch: 8,
  windowSize: 7,
  initialNumToRender: 8,
} as const;

const PathsBackButton = memo(function PathsBackButton({
  label,
  accentColor,
  textStyle,
  onPress,
}: {
  label: string;
  accentColor: string;
  textStyle: { color: string };
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.backRow, pressed && styles.pressedControl]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Ionicons name="chevron-back" size={22} color={accentColor} />
      <Text style={[styles.backText, textStyle]}>{label}</Text>
    </Pressable>
  );
});

const PathsContentCard = memo(function PathsContentCard({
  row,
  onOpen,
}: {
  row: AdminLearningPathRow;
  onOpen: (row: AdminLearningPathRow) => void;
}) {
  const meta = itemMeta(row);
  const learningItem = toLearningItem(row);
  const canOpen =
    isDocumentContent(learningItem) ||
    isLearningPathVideoContent(learningItem) ||
    isOttVideoContent(learningItem);

  return (
    <Pressable
      style={({ pressed }) => [styles.itemCard, pressed && canOpen && styles.pressedControl]}
      onPress={() => onOpen(row)}
      disabled={!canOpen}
    >
      <View style={styles.itemIcon}>
        <Ionicons name={meta.icon} size={20} color={STREAMING_GOLD} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.itemTitle} numberOfLines={2}>
          {row.title || 'Untitled'}
        </Text>
        <Text style={styles.itemMeta} numberOfLines={1}>
          {meta.label}
        </Text>
      </View>
      {canOpen ? <Ionicons name="chevron-forward" size={18} color={STREAMING_TEXT_MUTED} /> : null}
    </Pressable>
  );
});

const PathsTopicCard = memo(function PathsTopicCard({
  grp,
  gradient,
  onPress,
  icon = 'book-outline',
}: {
  grp: LearningPathTopicGroup;
  gradient?: [string, string, ...string[]];
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.topicCard, pressed && styles.pressedControl]}
      onPress={onPress}
    >
      <LinearGradient
        colors={gradient || ['#1A3557', '#254A73']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.topicIcon}
      >
        <Ionicons name={icon} size={22} color="#fff" />
      </LinearGradient>
      <View style={styles.cardBody}>
        <Text style={styles.topicTitle}>{grp.label}</Text>
        <Text style={styles.topicSub}>{grp.subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={STREAMING_TEXT_MUTED} />
    </Pressable>
  );
});

const PathsProductCard = memo(function PathsProductCard({
  group,
  pathsOnlyBrowse,
  pathFoldersLoading,
  allPathFoldersCount,
  countsPending,
  onPress,
}: {
  group: ProductGroup;
  pathsOnlyBrowse: boolean;
  pathFoldersLoading: boolean;
  allPathFoldersCount: number;
  /** Content still fetching — never show a "0 items" count mid-load. */
  countsPending: boolean;
  onPress: () => void;
}) {
  const catalog = matchPlatformProduct(group.code, group.label);
  const itemCount = group.itemCount ?? group.items.length;
  const isAbacus = pathsOnlyBrowse && isAbacusProductRef(group.code, group.label);
  const showLoadingSubtitle = countsPending && itemCount === 0;
  return (
    <Pressable
      style={({ pressed }) => [styles.productCard, pressed && styles.pressedControl]}
      onPress={onPress}
    >
      <LinearGradient
        colors={catalog?.gradient || ['#0B1F3A', '#153456']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.productIcon}
      >
        <Ionicons name={catalog?.icon || 'cube-outline'} size={26} color="#fff" />
      </LinearGradient>
      <View style={styles.cardBody}>
        <Text style={styles.productTitle}>{group.label}</Text>
        <Text style={styles.productSub}>
          {showLoadingSubtitle
            ? isAbacus
              ? 'Open Abacus hub · loading…'
              : 'Loading content…'
            : isAbacus
              ? (group.classCount ?? 0) > 0
                ? `Open Abacus hub · ${productBrowseStatsSubtitle(group.classCount ?? 0, itemCount)}`
                : `Open Abacus hub · ${itemCount} item${itemCount === 1 ? '' : 's'}`
              : pathFoldersLoading && allPathFoldersCount === 0 && (pathsOnlyBrowse || group.usesFolders)
                ? `${itemCount} item${itemCount === 1 ? '' : 's'}`
                : pathsOnlyBrowse || group.usesFolders
                  ? productBrowseStatsSubtitle(group.classCount ?? 0, itemCount)
                  : `${group.classCount ?? 0} class${(group.classCount ?? 0) === 1 ? '' : 'es'} · ${itemCount} item${itemCount === 1 ? '' : 's'}`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={STREAMING_TEXT_MUTED} />
    </Pressable>
  );
});

export function StreamingLearningPathsScreen({
  audience = 'admin',
  resetOnFocus = false,
  fromHomeStack = false,
}: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useAppAppearance();
  const params = useLocalSearchParams<{ contentId?: string; productCode?: string }>();
  const initialContentId = String(params.contentId || '').trim();
  const initialProductCode = String(params.productCode || '').trim();

  const clearPathParams = useCallback(() => {
    if (params.contentId || params.productCode) {
      router.setParams({ contentId: '', productCode: '' });
    }
  }, [params.contentId, params.productCode, router]);

  const cachedCatalog = useMemo(
    () => peekStreamingLearningPathCatalog(audience),
    [audience],
  );
  const hasWarmCatalog = Boolean(cachedCatalog?.products.length || cachedCatalog?.items.length);

  const [loading, setLoading] = useState(!hasWarmCatalog);
  const [products, setProducts] = useState<AdminProductAssignment[]>(() => cachedCatalog?.products ?? []);
  const [items, setItems] = useState<AdminLearningPathRow[]>(() => cachedCatalog?.items ?? []);
  const [licensedScope, setLicensedScope] = useState<TeacherProductScope | null>(
    () => cachedCatalog?.licensedScope ?? null,
  );
  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [selectedClassKey, setSelectedClassKey] = useState<string | null>(null);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [selectedChapterKey, setSelectedChapterKey] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [allPathFolders, setAllPathFolders] = useState<LicensedPathTopicFolder[]>(() => {
    const role = pathsFolderRole(audience);
    return role ? peekLicensedPathTopicFolders(role) ?? [] : [];
  });
  const [pathFoldersLoading, setPathFoldersLoading] = useState(() => {
    const role = pathsFolderRole(audience);
    return role ? !peekLicensedPathTopicFolders(role)?.length : false;
  });
  const [selectedOttRow, setSelectedOttRow] = useState<AdminLearningPathRow | null>(null);
  const deepLinkHandledRef = useRef(false);
  const productLinkHandledRef = useRef(false);
  const openOttDetailRef = useRef<(row: AdminLearningPathRow) => void>(() => {});
  const initialLoadDoneRef = useRef(false);
  const allPathFoldersRef = useRef(allPathFolders);
  allPathFoldersRef.current = allPathFolders;
  const includeAbacusRef = useRef<boolean | undefined>(
    audience === 'admin' ? undefined : hasAbacusAccess(user),
  );
  const PATHS_REFRESH_MS = 90_000;

  useEffect(() => {
    includeAbacusRef.current = audience === 'admin' ? undefined : hasAbacusAccess(user);
  }, [audience, user?.availableProducts, user?.productCodes]);

  const markCatalogFresh = useCallback(() => {
    markPathsCatalogFresh(audience);
  }, [audience]);

  const catalogIsFresh = useCallback(() => {
    return pathsCatalogIsFresh(audience, PATHS_REFRESH_MS);
  }, [audience]);

  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: ottAudience(audience),
    onOttContent: (item) => {
      const row = items.find((r) => String(r._id) === String(item._id || item.id));
      if (row) openOttDetailRef.current(row);
    },
  });

  /** Admin: school license. Teacher/student: per-user Abacus toggle from login. */
  const includeAbacus = includeAbacusRef.current;
  const showAbacusInPrograms =
    audience === 'admin'
      ? includeAbacus ?? schoolHasAbacusProduct(products.map((p) => p.productCode))
      : includeAbacus === true;
  const pathsOnlyBrowse = pathsFolderRole(audience) !== null;

  const refreshPathsData = useCallback(
    async (opts?: { background?: boolean; force?: boolean }) => {
      const role = pathsFolderRole(audience);
      const showFolderSpinner = Boolean(
        role && allPathFoldersRef.current.length === 0 && !opts?.background,
      );
      if (showFolderSpinner) setPathFoldersLoading(true);

      const forceNetwork = opts?.force === true;
      try {
        const [catalog, folders] = await Promise.all([
          loadStreamingLearningPathCatalog(audience, {
            refresh: forceNetwork,
            includeAbacus,
          }),
          role
            ? loadLicensedPathTopicFolders(role, { refresh: forceNetwork })
            : Promise.resolve([] as LicensedPathTopicFolder[]),
        ]);
        setProducts(catalog.products);
        setItems(catalog.items);
        setLicensedScope(catalog.licensedScope);
        if (role) setAllPathFolders(folders);
        markCatalogFresh();
      } finally {
        if (showFolderSpinner) setPathFoldersLoading(false);
        setLoading(false);
      }
    },
    [audience, includeAbacus, markCatalogFresh],
  );

  const load = useCallback(async () => {
    const role = pathsFolderRole(audience);
    const warmPeek = peekStreamingLearningPathCatalog(audience);
    const hasPeekProducts = Boolean(warmPeek?.products.length);
    const hasPeekItems = Boolean(warmPeek?.items.length);
    const hasPeekCatalog = hasPeekProducts || hasPeekItems;
    const hasPeekFolders = Boolean(role && peekLicensedPathTopicFolders(role)?.length);
    const hasCompleteWarmCatalog = hasPeekProducts && (hasPeekItems || hasPeekFolders);

    if (hasPeekCatalog) {
      setProducts(warmPeek!.products);
      setItems(warmPeek!.items);
      setLicensedScope(warmPeek!.licensedScope ?? null);
      if (hasCompleteWarmCatalog) {
        setLoading(false);
      } else {
        setLoading(true);
      }
    } else {
      setLoading(true);
    }

    if (role && !hasPeekFolders && allPathFoldersRef.current.length === 0) {
      setPathFoldersLoading(true);
    }

    void hydrateStreamingLearningPathCatalog(audience).then(() => {
      const warm = peekStreamingLearningPathCatalog(audience);
      const hydratedItems = Boolean(warm?.items.length);
      const hydratedComplete = Boolean(warm?.products.length) && hydratedItems;
      if (warm?.products.length || warm?.items.length) {
        setProducts(warm.products);
        setItems(warm.items);
        setLicensedScope(warm.licensedScope ?? null);
        if (hydratedComplete || hydratedItems) {
          setLoading(false);
        }
      }
    });

    if (role) {
      void hydrateLicensedPathTopicFolders(role).then((rows) => {
        if (rows?.length) {
          setAllPathFolders(rows);
          setPathFoldersLoading(false);
        }
      });
    }

    // Only skip network when warm cache already has products plus content or folders.
    if (hasCompleteWarmCatalog && catalogIsFresh()) {
      initialLoadDoneRef.current = true;
      setPathFoldersLoading(false);
      setLoading(false);
      return;
    }

    // Desktop parity: paint product tiles as soon as bootstrap/products resolve.
    void fetchStreamingLearningPathProducts(audience, includeAbacusRef.current)
      .then((prods) => {
        if (prods.length) {
          setProducts(prods);
        }
      })
      .catch(() => {});

    // Soft fetch — uses in-flight coalesce + memory cache (no refresh bypass).
    const refreshNetwork = () =>
      Promise.all([
        loadStreamingLearningPathCatalog(audience, { includeAbacus: includeAbacusRef.current }),
        role
          ? loadLicensedPathTopicFolders(role)
          : Promise.resolve([] as LicensedPathTopicFolder[]),
      ])
        .then(([catalog, folders]) => {
          setProducts(catalog.products);
          setItems(catalog.items);
          setLicensedScope(catalog.licensedScope);
          if (role) setAllPathFolders(folders);
          markCatalogFresh();
        })
        .finally(() => {
          setPathFoldersLoading(false);
          setLoading(false);
          initialLoadDoneRef.current = true;
        });

    if (hasPeekCatalog || hasPeekFolders) {
      InteractionManager.runAfterInteractions(() => {
        void refreshNetwork();
      });
      return;
    }

    await refreshNetwork();
  }, [audience, catalogIsFresh, markCatalogFresh]);

  useFocusEffect(
    useCallback(() => {
      if (initialLoadDoneRef.current && catalogIsFresh()) return;
      void load();
    }, [catalogIsFresh, load]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!initialLoadDoneRef.current) return;
      if (catalogIsFresh()) return;

      const task = InteractionManager.runAfterInteractions(() => {
        void refreshPathsData({ background: true });
      });
      return () => task.cancel();
    }, [catalogIsFresh, refreshPathsData]),
  );

  const resetBrowseState = useCallback(() => {
    setSelectedProductCode(null);
    setSelectedClassKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
    setSelectedOttRow(null);
    deepLinkHandledRef.current = false;
    productLinkHandledRef.current = false;
    closePreview();
    clearPathParams();
  }, [clearPathParams, closePreview]);

  useFocusEffect(
    useCallback(() => {
      if (!resetOnFocus) return;
      // Keep deep links from Home / dashboard program tiles.
      if (initialContentId || initialProductCode) return;
      resetBrowseState();
    }, [resetBrowseState, resetOnFocus, initialContentId, initialProductCode]),
  );

  const licensedProducts = useMemo(() => {
    const source =
      products.length > 0
        ? products
        : (licensedScope?.products || []).map((p) => ({
            productCode: p.productCode,
            productName: p.productName,
            classesFrom: undefined,
            classesTo: undefined,
          }));
    const ordered = sortProductsByCatalogOrder(
      source.map((p) => ({
        ...p,
        code: p.productCode,
        name: p.productName,
      })),
    ).map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      classesFrom: p.classesFrom,
      classesTo: p.classesTo,
    }));
    return showAbacusInPrograms ? ordered : filterOutAbacusProducts(ordered);
  }, [products, licensedScope, showAbacusInPrograms]);

  const viswamItems = useMemo(() => filterOutAbacusLearningPathRows(items), [items]);

  const visibleProductCodes = useMemo(
    () => products.map((product) => String(product.productCode || '').trim()).filter(Boolean),
    [products],
  );

  const productGroups = useMemo(() => {
    const groups = groupLearningPathsByProduct(viswamItems, licensedProducts, {
      keepEmpty: true,
    });
    const foldersReady = allPathFolders.length > 0 || !pathFoldersLoading;
    const contentPending = loading || pathFoldersLoading;

    const enriched = groups.map((group) => {
        const isAbacusGroup = isAbacusProductRef(group.code, group.label);
        const abacusRows = isAbacusGroup ? abacusPathBrowseRows(items, pathsOnlyBrowse) : [];

        if (!foldersReady && pathsOnlyBrowse && !isAbacusGroup) {
          const classCount = groupLearningPathsByClass(group.items).length;
          return {
            ...group,
            items: [],
            classCount,
            subCount: classCount,
            usesFolders: false,
            productFolders: [],
            folderCount: 0,
            itemCount: 0,
          };
        }

        const productFoldersRaw = pathsOnlyBrowse
          ? isAbacusGroup
            ? foldersForCatalogProduct(allPathFolders, group.code, group.label, abacusRows)
            : foldersForBrowseProduct(allPathFolders, group.code, group.label, visibleProductCodes)
          : pathsFolderRole(audience)
            ? foldersForCatalogProduct(allPathFolders, group.code, group.label, group.items)
            : foldersForCatalogProduct(allPathFolders, group.code, group.label);
        const scopedBrowse = licensedScope
          ? scopeFilterProductBrowse(
              productFoldersRaw,
              group.items,
              licensedScope,
              group.code,
              group.label,
            )
          : { folders: productFoldersRaw, items: group.items };
        const productFolders = scopedBrowse.folders;
        const scopedGroupItems = scopedBrowse.items;
        const itemsInFolders = itemsAssignedToProductFolders(scopedGroupItems, productFolders);
        const usesFolders = isAbacusGroup ? false : productFolders.length > 0;
        const browseItems = isAbacusGroup
          ? abacusRows
          : pathsOnlyBrowse
            ? usesFolders
              ? itemsInFolders
              : []
            : group.items;
        const inFolderItemCount = pathsOnlyBrowse
          ? countItemsInProductFolders(scopedGroupItems, productFolders)
          : 0;
        const browseStats = pathsOnlyBrowse
          ? {
              rootFolderCount: productFolders.filter((folder) => !folderParentId(folder)).length,
              totalFolderCount: productFolders.length,
              itemCount: inFolderItemCount,
            }
          : null;
        const classCount = usesFolders
          ? browseStats?.rootFolderCount ?? childFolders(productFolders, null).length
          : groupLearningPathsByClass(group.items).length;
        const itemCount = isAbacusGroup
          ? abacusRows.length
          : pathsOnlyBrowse
            ? inFolderItemCount
            : group.items.length;
        return {
          ...group,
          items: browseItems,
          classCount,
          subCount: classCount,
          usesFolders,
          productFolders,
          folderCount: productFolders.length,
          itemCount,
        };
      });

    if (contentPending) {
      return enriched;
    }
    return filterBrowseProductGroups(enriched, {
      keepLicensedCodes: licensedProducts.map((p) => p.productCode),
      keepAbacusEmpty: showAbacusInPrograms,
    });
  }, [
    viswamItems,
    items,
    licensedProducts,
    allPathFolders,
    pathFoldersLoading,
    loading,
    audience,
    pathsOnlyBrowse,
    visibleProductCodes,
    licensedScope,
    showAbacusInPrograms,
  ]);

  const selectedProduct = useMemo(
    () =>
      selectedProductCode
        ? findProductGroupByCatalogCode(selectedProductCode, productGroups)
        : null,
    [productGroups, selectedProductCode],
  );

  const selectedUsesFolderTree = Boolean(selectedProduct?.usesFolders);

  const productPathFolders = useMemo(
    () =>
      selectedProduct && selectedUsesFolderTree
        ? selectedProduct.productFolders || []
        : [],
    [selectedProduct, selectedUsesFolderTree],
  );

  const foldersPending = pathFoldersLoading && allPathFolders.length === 0;

  const currentPathFolder = useMemo(
    () => folderById(productPathFolders, currentFolderId),
    [productPathFolders, currentFolderId],
  );

  const folderChildGroups = useMemo((): LearningPathTopicGroup[] => {
    if (!selectedProduct || !selectedUsesFolderTree) return [];
    return childFolders(productPathFolders, currentFolderId).map((folder) => {
      const videoCount = countItemsInFolderTree(
        selectedProduct.items,
        productPathFolders,
        folder._id,
      );
      return {
        key: `folder::${folder._id}`,
        label: folder.name,
        subtitle: folderSubtitle(folder._id, productPathFolders, videoCount),
        items: [],
      };
    });
  }, [selectedProduct, productPathFolders, currentFolderId, selectedUsesFolderTree]);

  const folderItems = useMemo(() => {
    if (!currentFolderId || !selectedProduct) return [];
    const folderId = normalizePathTopicFolderId(currentFolderId);
    if (!folderId) return [];
    return sortLearningPathContentRows(
      selectedProduct.items.filter(
        (row) => normalizePathTopicFolderId(row.pathTopicFolderId) === folderId,
      ),
    );
  }, [currentFolderId, selectedProduct]);

  const unassignedProductItems = useMemo(() => {
    if (pathsOnlyBrowse) return [];
    if (!selectedProduct || currentFolderId) return [];
    if (!selectedProduct.usesFolders) return [];
    return sortLearningPathContentRows(
      selectedProduct.items.filter((row) => !normalizePathTopicFolderId(row.pathTopicFolderId)),
    );
  }, [selectedProduct, currentFolderId, pathsOnlyBrowse]);

  const classGroups = useMemo(
    () => (selectedProduct ? groupLearningPathsByClass(selectedProduct.items) : []),
    [selectedProduct],
  );

  const selectedClass = useMemo(
    () => classGroups.find((t) => t.key === selectedClassKey) ?? null,
    [classGroups, selectedClassKey],
  );

  const subjectGroups = useMemo(
    () => (selectedClass ? groupLearningPathsBySubject(selectedClass.items) : []),
    [selectedClass],
  );

  const selectedSubject = useMemo(
    () => subjectGroups.find((g) => g.key === selectedSubjectKey) ?? null,
    [subjectGroups, selectedSubjectKey],
  );

  const segmentGrouping = useMemo(
    () =>
      selectedProduct
        ? learningPathSegmentGrouping(selectedProduct.code, selectedProduct.label)
        : 'chapter',
    [selectedProduct],
  );
  const segmentSingular = segmentGrouping === 'unit' ? 'unit' : 'chapter';
  const segmentPlural = segmentGrouping === 'unit' ? 'units' : 'chapters';

  const chapterGroups = useMemo(
    () =>
      selectedSubject
        ? groupLearningPathsByChapter(selectedSubject.items, segmentGrouping)
        : [],
    [selectedSubject, segmentGrouping],
  );

  const subjectContentSplit = useMemo(
    () =>
      selectedSubject
        ? splitSubjectContentByChapter(selectedSubject.items, segmentGrouping)
        : null,
    [selectedSubject, segmentGrouping],
  );

  const selectedChapter = useMemo(
    () => chapterGroups.find((g) => g.key === selectedChapterKey) ?? null,
    [chapterGroups, selectedChapterKey],
  );

  const sortedChapterItems = useMemo(
    () => sortLearningPathContentRows(selectedChapter?.items ?? []),
    [selectedChapter],
  );

  const sortedDirectItems = useMemo(() => {
    const direct = subjectContentSplit?.directItems ?? [];
    return sortLearningPathContentRows(direct);
  }, [subjectContentSplit]);

  const openOttDetail = useCallback((row: AdminLearningPathRow) => {
    setSelectedOttRow(row);
  }, []);
  openOttDetailRef.current = openOttDetail;

  const openRow = useCallback(
    (row: AdminLearningPathRow) => {
      const learningItem = toLearningItem(row);
      if (isOttVideoContent(learningItem)) {
        if (audience === 'super-admin') {
          openLearningPathItem(learningItem);
          return;
        }
        openOttDetail(row);
        return;
      }
      openLearningPathItem(learningItem);
    },
    [audience, openLearningPathItem, openOttDetail],
  );

  useEffect(() => {
    // Allow deep links as soon as we have products/items (desktop progressive paint).
    if (loading && products.length === 0 && items.length === 0) return;

    if (initialProductCode && !productLinkHandledRef.current) {
      const resolved =
        resolveProductGroupCatalogCode(initialProductCode, productGroups) ?? initialProductCode;
      const exists =
        Boolean(findProductGroupByCatalogCode(initialProductCode, productGroups)) ||
        licensedProducts.some(
          (p) =>
            p.productCode === initialProductCode ||
            productCodesMatchCatalog(initialProductCode, p.productCode, p.productName),
        );
      if (exists) {
        productLinkHandledRef.current = true;
        if (
          pathsOnlyBrowse &&
          isAbacusProductRef(resolved) &&
          (audience === 'admin' || audience === 'teacher' || audience === 'student')
        ) {
          navigateToLicensedProgram(router, audience, resolved, user);
          if (!initialContentId) clearPathParams();
          return;
        }
        setSelectedProductCode(resolved);
        if (!initialContentId) clearPathParams();
      }
    }

    if (!items.length) return;
    if (!initialContentId || deepLinkHandledRef.current) return;

    const row = items.find((r) => String(r._id) === initialContentId);
    if (!row) return;

    deepLinkHandledRef.current = true;
    const { code, group } = findProductGroupForRow(row, productGroups);
    const resolvedCode =
      resolveProductGroupCatalogCode(code || initialProductCode, productGroups) ||
      code ||
      initialProductCode;
    const opensOtt = isOttVideoContent(toLearningItem(row));
    if (resolvedCode) {
      setSelectedProductCode(resolvedCode);
      const folderId = normalizePathTopicFolderId(row.pathTopicFolderId);
      if (folderId) {
        setCurrentFolderId(folderId);
      } else if (group && !opensOtt) {
        const classKey = findTopicKeyForRow(row, group.items);
        if (classKey) setSelectedClassKey(classKey);
      }
    }
    clearPathParams();
    requestAnimationFrame(() => openRow(row));
  }, [
    loading,
    products.length,
    items,
    productGroups,
    licensedProducts,
    initialContentId,
    initialProductCode,
    openRow,
    clearPathParams,
    pathsOnlyBrowse,
    audience,
    router,
    user,
  ]);

  useEffect(() => {
    if (!pathsOnlyBrowse || !selectedProductCode || !selectedProduct) return;
    if (!isAbacusProductRef(selectedProduct.code, selectedProduct.label)) return;
    if (audience !== 'admin' && audience !== 'teacher' && audience !== 'student') return;
    navigateToLicensedProgram(router, audience, selectedProduct.code, user);
    setSelectedProductCode(null);
    setSelectedClassKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
  }, [
    audience,
    pathsOnlyBrowse,
    router,
    selectedProduct,
    selectedProductCode,
    user,
  ]);

  const goProducts = useCallback(() => {
    const atProgramsRoot =
      !selectedProductCode &&
      !selectedClassKey &&
      !selectedSubjectKey &&
      !selectedChapterKey &&
      !currentFolderId &&
      !selectedOttRow;
    if (fromHomeStack && atProgramsRoot) {
      router.back();
      return;
    }
    setSelectedProductCode(null);
    setSelectedClassKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
    setSelectedOttRow(null);
    productLinkHandledRef.current = false;
    clearPathParams();
  }, [
    clearPathParams,
    fromHomeStack,
    router,
    selectedOttRow,
    selectedProductCode,
    selectedClassKey,
    selectedSubjectKey,
    selectedChapterKey,
  ]);

  const goClasses = useCallback(() => {
    setSelectedClassKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setSelectedOttRow(null);
    clearPathParams();
  }, [clearPathParams]);

  const goSubjects = useCallback(() => {
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setSelectedOttRow(null);
    clearPathParams();
  }, [clearPathParams]);

  const goChapters = useCallback(() => {
    setSelectedChapterKey(null);
    setSelectedOttRow(null);
    clearPathParams();
  }, [clearPathParams]);

  const goFolderParent = useCallback(() => {
    if (currentPathFolder) {
      setCurrentFolderId(folderParentId(currentPathFolder));
    } else {
      goProducts();
    }
    clearPathParams();
  }, [clearPathParams, currentPathFolder, goProducts]);

  const openPathFolder = useCallback((folderKey: string) => {
    const id = normalizePathTopicFolderId(folderKey.replace(/^folder::/, '')) || null;
    startTransition(() => {
      setCurrentFolderId(id);
      setSelectedOttRow(null);
      clearPathParams();
    });
  }, [clearPathParams]);

  const exitToHome = useCallback(() => {
    router.back();
  }, [router]);

  // Hardware (phone) back: step back one level within My Classes instead of
  // jumping straight to Home.
  useFocusEffect(
    useCallback(() => {
      const onBack = () => {
        if (selectedOttRow) {
          setSelectedOttRow(null);
          if (fromHomeStack && !selectedProductCode && !selectedClassKey) {
            router.back();
          }
          return true;
        }
        if (selectedChapterKey) {
          goChapters();
          return true;
        }
        if (selectedSubjectKey) {
          goSubjects();
          return true;
        }
        if (selectedClassKey) {
          goClasses();
          return true;
        }
        if (currentFolderId) {
          goFolderParent();
          return true;
        }
        if (selectedProductCode) {
          goProducts();
          return true;
        }
        return false;
      };
      const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
      return () => sub.remove();
    }, [
      fromHomeStack,
      goChapters,
      goClasses,
      goFolderParent,
      goProducts,
      goSubjects,
      router,
      currentFolderId,
      selectedChapterKey,
      selectedClassKey,
      selectedOttRow,
      selectedProductCode,
      selectedSubjectKey,
    ]),
  );

  const themeStyles = useMemo(
    () => ({
      pageTitle: { color: colors.text },
      pageSub: { color: colors.textMuted },
      backText: { color: colors.accent },
      empty: { color: colors.textMuted },
    }),
    [colors],
  );

  const selectProduct = useCallback(
    (code: string) => {
      startTransition(() => {
        setSelectedProductCode(code);
        setSelectedClassKey(null);
        setCurrentFolderId(null);
        setSelectedOttRow(null);
        productLinkHandledRef.current = false;
        clearPathParams();
      });
    },
    [clearPathParams],
  );

  const openLicensedProduct = useCallback(
    (code: string, label?: string) => {
      if (
        pathsOnlyBrowse &&
        isAbacusProductRef(code, label) &&
        (audience === 'admin' || audience === 'teacher' || audience === 'student')
      ) {
        navigateToLicensedProgram(router, audience, code, user);
        return;
      }
      selectProduct(code);
    },
    [audience, pathsOnlyBrowse, router, selectProduct, user],
  );

  const selectClass = useCallback((classKey: string) => {
    startTransition(() => {
      setSelectedOttRow(null);
      setSelectedClassKey(classKey);
    });
  }, []);

  const selectSubject = useCallback((subjectKey: string) => {
    startTransition(() => {
      setSelectedSubjectKey(subjectKey);
      setSelectedOttRow(null);
      clearPathParams();
    });
  }, [clearPathParams]);

  const selectChapter = useCallback((chapterKey: string) => {
    startTransition(() => {
      setSelectedChapterKey(chapterKey);
      setSelectedOttRow(null);
      clearPathParams();
    });
  }, [clearPathParams]);

  const renderBack = (label: string, onPress: () => void) => (
    <PathsBackButton
      label={label}
      accentColor={colors.accent}
      textStyle={themeStyles.backText}
      onPress={onPress}
    />
  );

  const renderContentCard = (row: AdminLearningPathRow) => (
    <PathsContentCard key={String(row._id)} row={row} onOpen={openRow} />
  );

  const renderGroupCard = (
    grp: LearningPathTopicGroup,
    onPress: () => void,
    gradient?: [string, string, ...string[]],
    icon?: keyof typeof Ionicons.glyphMap,
  ) => (
    <PathsTopicCard key={grp.key} grp={grp} gradient={gradient} onPress={onPress} icon={icon} />
  );

  const previewModal = (
    <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
  );

  // Desktop parity: only block when we have nothing to show yet.
  const awaitingInitialData = loading && products.length === 0 && items.length === 0;
  if (awaitingInitialData) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        <LoadingView label={`Loading ${MY_CLASSES_LABEL.toLowerCase()}…`} variant="auto" />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedOttRow && audience !== 'super-admin') {
    const rowCode = resolvePathRowProductCode(selectedOttRow);
    const productLabel =
      selectedProduct?.label ||
      products.find((p) => p.productCode === rowCode)?.productName ||
      rowCode ||
      'Program';
    const topicLabel =
      adminLearningPathSubjectName(selectedOttRow) ||
      selectedClass?.label ||
      'Content';
    return (
      <>
        <PathsOttVideoDetail
          row={selectedOttRow}
          audience={ottAudience(audience)}
          topicLabel={topicLabel}
          productLabel={productLabel}
          onBack={() => {
            setSelectedOttRow(null);
            if (fromHomeStack) {
              router.back();
            }
          }}
        />
        {previewModal}
      </>
    );
  }

  if (
    selectedChapter &&
    selectedSubject &&
    selectedClass &&
    selectedProduct &&
    !pathsOnlyBrowse &&
    !selectedUsesFolderTree
  ) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack(selectedSubject.label, goChapters)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedChapter.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {selectedClass.label} · {selectedSubject.label} · {selectedProduct.label}
          </Text>
        </View>
        <FlatList
          data={sortedChapterItems}
          keyExtractor={(item) => String(item._id)}
          contentContainerStyle={styles.list}
          {...LIST_PERF}
          ListEmptyComponent={
            <Text style={[styles.empty, themeStyles.empty]}>
              No content in this {segmentSingular} yet.
            </Text>
          }
          renderItem={({ item }) => renderContentCard(item)}
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (
    selectedSubject &&
    selectedClass &&
    selectedProduct &&
    !selectedChapter &&
    !pathsOnlyBrowse &&
    !selectedUsesFolderTree
  ) {
    const { directItems, chapterGroups: subjectChapterGroups } =
      subjectContentSplit ?? { directItems: [], chapterGroups: [] };

    if (subjectChapterGroups.length === 0) {
      return (
        <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
          {renderBack(selectedClass.label, goSubjects)}
          <View style={styles.header}>
            <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedSubject.label}</Text>
            <Text style={[styles.pageSub, themeStyles.pageSub]}>
              {sortedDirectItems.length} item{sortedDirectItems.length === 1 ? '' : 's'} · {selectedProduct.label}
            </Text>
          </View>
          <FlatList
            data={sortedDirectItems}
            keyExtractor={(item) => String(item._id)}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={[styles.empty, themeStyles.empty]}>No content for this subject yet.</Text>
            }
            renderItem={({ item }) => renderContentCard(item)}
          />
          {previewModal}
        </SafeAreaView>
      );
    }

    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack(selectedClass.label, goSubjects)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedSubject.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {subjectChapterGroups.length}{' '}
            {subjectChapterGroups.length === 1 ? segmentSingular : segmentPlural}
            {sortedDirectItems.length > 0
              ? ` · ${sortedDirectItems.length} lesson${sortedDirectItems.length === 1 ? '' : 's'}`
              : ''}{' '}
            · {selectedProduct.label}
          </Text>
        </View>
        <FlatList
          data={subjectChapterGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListFooterComponent={
            sortedDirectItems.length > 0 ? (
              <View style={styles.directItemsBlock}>
                {sortedDirectItems.map((item) => renderContentCard(item))}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <Text style={[styles.empty, themeStyles.empty]}>
              No {segmentPlural} for this subject yet.
            </Text>
          }
          renderItem={({ item: grp }) =>
            renderGroupCard(grp, () => selectChapter(grp.key), catalog?.gradient)
          }
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedClass && selectedProduct && !pathsOnlyBrowse && !selectedUsesFolderTree) {
    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack(selectedProduct.label, goClasses)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedClass.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {subjectGroups.length} subject{subjectGroups.length === 1 ? '' : 'es'} ·{' '}
            {selectedProduct.label}
          </Text>
        </View>
        <FlatList
          data={subjectGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={[styles.empty, themeStyles.empty]}>No subjects in this class yet.</Text>
          }
          renderItem={({ item: grp }) =>
            renderGroupCard(grp, () => selectSubject(grp.key), catalog?.gradient)
          }
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedProduct && selectedUsesFolderTree && currentFolderId && !currentPathFolder) {
    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack(selectedProduct.label, goFolderParent)}
        {foldersPending ? (
          <LoadingView label="Loading folders…" variant="auto" />
        ) : (
          <View style={styles.header}>
            <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
            <Text style={[styles.pageSub, themeStyles.pageSub]}>Folder not found</Text>
          </View>
        )}
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedProduct && selectedUsesFolderTree && currentFolderId && currentPathFolder) {
    const backLabel =
      folderById(productPathFolders, folderParentId(currentPathFolder))?.name ||
      selectedProduct.label;
    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    const folderContentPending = pathFoldersLoading && folderChildGroups.length === 0 && folderItems.length === 0;
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack(backLabel, goFolderParent)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{currentPathFolder.name}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {folderSubtitle(
              currentPathFolder._id,
              productPathFolders,
              countItemsInFolderTree(selectedProduct.items, productPathFolders, currentPathFolder._id),
            )}{' '}
            · {selectedProduct.label}
          </Text>
        </View>
        {folderContentPending ? (
          <LoadingView label="Loading videos…" variant="auto" />
        ) : (
          <FlatList
            data={folderChildGroups}
            keyExtractor={(item) => item.key}
            contentContainerStyle={styles.list}
            ListFooterComponent={
              folderItems.length > 0 ? (
                <View style={styles.directItemsBlock}>
                  {folderItems.map((item) => renderContentCard(item))}
                </View>
              ) : folderChildGroups.length === 0 ? (
                <Text style={[styles.empty, themeStyles.empty]}>No content in this folder yet.</Text>
              ) : null
            }
            ListEmptyComponent={
              folderItems.length === 0 ? (
                <Text style={[styles.empty, themeStyles.empty]}>No content in this folder yet.</Text>
              ) : null
            }
            renderItem={({ item: grp }) =>
              renderGroupCard(grp, () => openPathFolder(grp.key), catalog?.gradient)
            }
          />
        )}
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedProduct && selectedUsesFolderTree && !currentFolderId) {
    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    if (foldersPending) {
      return (
        <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
          {renderBack('Programs', goProducts)}
          <View style={styles.header}>
            <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
            <Text style={[styles.pageSub, themeStyles.pageSub]}>Loading folders…</Text>
          </View>
          <LoadingView label="Loading folders…" variant="auto" />
          {previewModal}
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack('Programs', goProducts)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {(loading || pathFoldersLoading) &&
            (selectedProduct.itemCount ?? selectedProduct.items.length) === 0
              ? 'Loading content…'
              : productBrowseStatsSubtitle(
                  folderChildGroups.length,
                  selectedProduct.itemCount ?? selectedProduct.items.length,
                )}
          </Text>
        </View>
        <FlatList
          data={folderChildGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={[styles.empty, themeStyles.empty]}>
              No folders for this program yet.
            </Text>
          }
          ListFooterComponent={
            !pathsOnlyBrowse && unassignedProductItems.length > 0 ? (
              <View style={styles.unassignedBlock}>
                <Text style={[styles.pageSub, themeStyles.pageSub, styles.unassignedTitle]}>
                  Other content
                </Text>
                {unassignedProductItems.map((item) => renderContentCard(item))}
              </View>
            ) : null
          }
          renderItem={({ item: grp }) =>
            renderGroupCard(grp, () => openPathFolder(grp.key), catalog?.gradient, 'folder-open-outline')
          }
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedProduct && pathsOnlyBrowse && !selectedUsesFolderTree) {
    if (foldersPending) {
      return (
        <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
          {renderBack('Programs', goProducts)}
          <View style={styles.header}>
            <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
            <Text style={[styles.pageSub, themeStyles.pageSub]}>Loading folders…</Text>
          </View>
          <LoadingView label="Loading folders…" variant="auto" />
          {previewModal}
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack('Programs', goProducts)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>No folders for this program yet</Text>
        </View>
        <View style={styles.list}>
          <Text style={[styles.empty, themeStyles.empty]}>
            No folders for this program yet. Ask your admin to set up folders in Super Admin →
            Paths. Use class labels in folder names (e.g. Class 6 → Topic 1).
          </Text>
        </View>
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedProduct && !pathsOnlyBrowse && !selectedUsesFolderTree) {
    const catalog = matchPlatformProduct(selectedProduct.code, selectedProduct.label);
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {renderBack('Programs', goProducts)}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{selectedProduct.label}</Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>
            {loading && selectedProduct.items.length === 0
              ? 'Loading content…'
              : `${classGroups.length} class${classGroups.length === 1 ? '' : 'es'} · ${selectedProduct.items.length} item${selectedProduct.items.length === 1 ? '' : 's'}`}
          </Text>
        </View>
        <FlatList
          data={classGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            selectedProduct.items.length > 0 ? (
              <View style={styles.directItemsBlock}>
                {selectedProduct.items.map((item) => renderContentCard(item))}
              </View>
            ) : (
              <Text style={[styles.empty, themeStyles.empty]}>
                No classes assigned for this program yet.
              </Text>
            )
          }
          renderItem={({ item: cls }) =>
            renderGroupCard(
              cls,
              () => selectClass(cls.key),
              catalog?.gradient,
            )
          }
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
      <FlatList
        data={productGroups}
        keyExtractor={(g) => g.code}
        contentContainerStyle={styles.list}
        {...LIST_PERF}
        ListHeaderComponent={
          <>
            {fromHomeStack ? renderBack('Home', exitToHome) : null}
            <View style={styles.header}>
              <Text style={[styles.pageTitle, themeStyles.pageTitle]}>{MY_CLASSES_LABEL}</Text>
              <Text style={[styles.pageSub, themeStyles.pageSub]}>
                Choose a program, then pick a folder
              </Text>
            </View>
          </>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, themeStyles.empty]}>
            {items.length
              ? 'No programs with content yet.'
              : audience === 'super-admin'
                ? 'No products configured yet.'
                : 'No products licensed for your school yet.'}
          </Text>
        }
        renderItem={({ item: group }) => (
          <PathsProductCard
            group={group}
            pathsOnlyBrowse={pathsOnlyBrowse}
            pathFoldersLoading={pathFoldersLoading}
            allPathFoldersCount={allPathFolders.length}
            countsPending={loading || pathFoldersLoading}
            onPress={() => openLicensedProduct(group.code, group.label)}
          />
        )}
      />
      {previewModal}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  pressedControl: { opacity: 0.75 },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['4'],
    paddingBottom: spacing['2'],
    gap: 6,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  pageSub: {
    fontSize: 14,
    lineHeight: 20,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['2'],
    paddingBottom: spacing['1'],
  },
  backText: {
    fontSize: 15,
    fontWeight: '700',
  },
  list: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 48,
  },
  directItemsBlock: {
    marginBottom: spacing['4'],
    gap: 10,
  },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  productIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productTitle: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
  },
  productSub: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  topicCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  topicIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  topicSub: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 12,
    marginTop: 2,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(212, 175, 90, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 90, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  itemMeta: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 12,
    marginTop: 3,
  },
  cardBody: { flex: 1, gap: 2 },
  empty: {
    textAlign: 'center',
    marginTop: 32,
    fontSize: 14,
    lineHeight: 20,
  },
  unassignedBlock: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  unassignedTitle: {
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
});
