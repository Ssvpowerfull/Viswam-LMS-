import { useCallback, useEffect, useMemo, useRef, useState, memo, startTransition } from 'react';
import { BackHandler, FlatList, InteractionManager, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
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
  countItemsInProductFolders,
  folderById,
  folderParentId,
  foldersForBrowseProduct,
  foldersForCatalogProduct,
  itemsAssignedToProductFolders,
} from '@/src/lib/super-admin/paths-folder-tree';
import {
  dedupeLicensedProductsByCatalog,
  matchPlatformProduct,
  findProductGroupByCatalogCode,
  productCodesMatchCatalog,
  resolveProductGroupCatalogCode,
} from '@/src/lib/product-catalog';
import { getProductPoster } from '@/src/lib/product-posters';
import { MY_CLASSES_LABEL, type PathsAudience } from '@/src/lib/paths-navigation';
import { useTabPressReset } from '@/src/navigation/tab-reset';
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
  /** My Classes tab - always reopen at programs list. */
  resetOnFocus?: boolean;
  /** Opened from Home stack - back at root returns to dashboard. */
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
  posterUrl?: string;
  posterCacheKey?: string;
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
  cinematic = false,
  lessonIndex,
  gradient,
}: {
  row: AdminLearningPathRow;
  onOpen: (row: AdminLearningPathRow) => void;
  cinematic?: boolean;
  lessonIndex?: number;
  gradient?: [string, string, ...string[]];
}) {
  const meta = itemMeta(row);
  const learningItem = toLearningItem(row);
  const canOpen =
    isDocumentContent(learningItem) ||
    isLearningPathVideoContent(learningItem) ||
    isOttVideoContent(learningItem);

  if (cinematic) {
    const kind = learningPathContentDisplayKind(learningItem);
    const isVideo = kind === 'video' || kind === 'ott';
    return (
      <Pressable
        style={({ pressed }) => [styles.lessonCard, pressed && canOpen && styles.pressedControl]}
        onPress={() => onOpen(row)}
        disabled={!canOpen}
      >
        <LinearGradient
          colors={gradient || ['#102743', '#1C4A76', '#0B1F3A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.lessonArtwork}
        >
          <View style={styles.lessonArtworkOrb} pointerEvents="none" />
          <View style={styles.lessonPlay}>
            <Ionicons
              name={isVideo ? 'play' : meta.icon}
              size={22}
              color="#132A45"
            />
          </View>
          {lessonIndex !== undefined ? (
            <Text style={styles.lessonArtworkNumber}>
              {String(lessonIndex + 1).padStart(2, '0')}
            </Text>
          ) : null}
        </LinearGradient>
        <View style={styles.lessonBody}>
          <Text style={styles.lessonEyebrow}>
            {isVideo ? 'VIDEO LESSON' : learningPathContentTypeLabel(learningItem).toUpperCase()}
            {lessonIndex !== undefined
              ? `  ·  ${String(lessonIndex + 1).padStart(2, '0')}`
              : ''}
          </Text>
          <Text style={styles.lessonTitle} numberOfLines={2}>
            {row.title || 'Untitled lesson'}
          </Text>
          <Text style={styles.lessonMeta} numberOfLines={1}>
            {meta.label}
          </Text>
          {canOpen ? (
            <View style={styles.watchRow}>
              <Text style={styles.watchText}>{isVideo ? 'WATCH NOW' : 'OPEN LESSON'}</Text>
              <Ionicons name="arrow-forward" size={14} color="#F6D98D" />
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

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
        <View style={styles.contentTypePill}>
          <Text style={styles.contentTypeText}>{learningPathContentTypeLabel(learningItem)}</Text>
        </View>
        <Text style={styles.itemTitle} numberOfLines={2}>
          {row.title || 'Untitled'}
        </Text>
        <Text style={styles.itemMeta} numberOfLines={1}>
          {meta.label}
        </Text>
      </View>
      {canOpen ? (
        <View style={styles.cardArrow}>
          <Ionicons name="arrow-forward" size={16} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  );
});

const PathsTopicCard = memo(function PathsTopicCard({
  grp,
  gradient,
  onPress,
  icon = 'book-outline',
  journeyIndex,
}: {
  grp: LearningPathTopicGroup;
  gradient?: [string, string, ...string[]];
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  journeyIndex?: number;
}) {
  const isJourney = journeyIndex !== undefined;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.topicCard,
        isJourney && styles.journeyCard,
        pressed && styles.pressedControl,
      ]}
      onPress={onPress}
    >
      {isJourney ? (
        <LinearGradient
          colors={gradient || ['#1A3557', '#B8973A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.journeyAccent}
        />
      ) : null}
      <LinearGradient
        colors={gradient || ['#1A3557', '#254A73']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.topicIcon}
      >
        <Ionicons name={icon} size={22} color="#fff" />
        {isJourney ? (
          <View style={styles.journeyStepBadge}>
            <Text style={styles.journeyStepNumber}>
              {String((journeyIndex ?? 0) + 1).padStart(2, '0')}
            </Text>
          </View>
        ) : null}
      </LinearGradient>
      <View style={styles.cardBody}>
        <Text style={styles.topicEyebrow}>
          {isJourney
            ? `PATHWAY ${String((journeyIndex ?? 0) + 1).padStart(2, '0')}`
            : icon === 'folder-open-outline'
              ? 'LEARNING FOLDER'
              : 'LEARNING COLLECTION'}
        </Text>
        <Text style={styles.topicTitle}>{grp.label}</Text>
        <Text style={styles.topicSub}>
          {isJourney
            ? 'Continue through this learning pathway'
            : icon === 'folder-open-outline'
              ? 'Open this folder to continue'
              : 'Open to continue learning'}
        </Text>
      </View>
      <View style={styles.cardArrow}>
        <Ionicons name="arrow-forward" size={16} color="#fff" />
      </View>
    </Pressable>
  );
});

const PathsFolderHero = memo(function PathsFolderHero({
  title,
  subtitle,
  gradient,
}: {
  title: string;
  subtitle: string;
  gradient?: [string, string, ...string[]];
}) {
  return (
    <LinearGradient
      colors={gradient || ['#081525', '#1B3F65']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.folderHero}
    >
      <View style={styles.folderHeroOrb} pointerEvents="none" />
      <View style={styles.folderHeroBadge}>
        <Ionicons name="map-outline" size={12} color="#F6D98D" />
        <Text style={styles.folderHeroBadgeText}>YOUR LEARNING JOURNEY</Text>
      </View>
      <Text style={styles.folderHeroTitle}>{title}</Text>
      <Text style={styles.folderHeroSubtitle}>{subtitle}</Text>
      <View style={styles.folderHeroHint}>
        <Ionicons name="navigate-circle-outline" size={17} color="#F6D98D" />
        <Text style={styles.folderHeroHintText}>Choose your next pathway below</Text>
      </View>
    </LinearGradient>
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
  /** Content still fetching - never show a "0 items" count mid-load. */
  countsPending: boolean;
  onPress: () => void;
}) {
  const catalog = matchPlatformProduct(group.code, group.label);
  const poster = getProductPoster(
    catalog?.key || group.code,
    group.posterUrl,
    group.posterCacheKey,
  );
  const itemCount = group.itemCount ?? group.items.length;
  const isAbacus = pathsOnlyBrowse && isAbacusProductRef(group.code, group.label);
  const showLoadingSubtitle = countsPending && itemCount === 0;
  return (
    <Pressable
      style={({ pressed }) => [styles.productCard, pressed && styles.pressedControl]}
      onPress={onPress}
    >
      {poster ? (
        <Image
          source={poster}
          style={styles.productPoster}
          contentFit="contain"
          cachePolicy="memory-disk"
        />
      ) : null}
      <LinearGradient
        colors={[
          'rgba(7, 16, 30, 0.12)',
          'rgba(7, 16, 30, 0.68)',
          'rgba(7, 16, 30, 0.97)',
        ]}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.productGlow} pointerEvents="none" />
      <View style={styles.productTopRow}>
        <View style={styles.programBadge}>
          <Ionicons name="sparkles" size={11} color="#F6D98D" />
          <Text style={styles.programBadgeText}>YOUR PROGRAM</Text>
        </View>
        <View style={styles.productRoundArrow}>
          <Ionicons name="arrow-up" size={18} color="#fff" style={styles.diagonalArrow} />
        </View>
      </View>
      <View style={styles.productCardContent}>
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
              ? 'Preparing your Abacus hub…'
              : 'Preparing your learning space…'
            : isAbacus
              ? 'Open the Abacus learning hub'
              : pathFoldersLoading && allPathFoldersCount === 0
                ? 'Preparing your learning space…'
                : 'Continue your learning journey'}
        </Text>
      </View>
      </View>
      <View style={styles.exploreRow}>
        <Text style={styles.exploreText}>EXPLORE PROGRAM</Text>
        <View style={styles.exploreLine} />
      </View>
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
    const contentId = Array.isArray(params.contentId) ? params.contentId[0] : params.contentId;
    const productCode = Array.isArray(params.productCode) ? params.productCode[0] : params.productCode;
    const hasContent = Boolean(String(contentId || '').trim());
    const hasProduct = Boolean(String(productCode || '').trim());
    if (!hasContent && !hasProduct) return;
    router.setParams({ contentId: '', productCode: '' });
  }, [params.contentId, params.productCode, router]);

  const cachedCatalog = useMemo(
    () => peekStreamingLearningPathCatalog(audience),
    [audience],
  );
  const hasWarmCatalog = Boolean(cachedCatalog?.products.length || cachedCatalog?.items.length);

  const [loading, setLoading] = useState(!hasWarmCatalog);
  const [pathsLoadError, setPathsLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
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

  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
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
      setPathsLoadError(null);
      if (forceNetwork) setRefreshing(true);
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
      } catch {
        setPathsLoadError('Unable to load your programs. Check your connection and try again.');
      } finally {
        setRefreshing(false);
        if (showFolderSpinner) setPathFoldersLoading(false);
        setLoading(false);
      }
    },
    [audience, includeAbacus, markCatalogFresh],
  );

  const load = useCallback(async () => {
    setPathsLoadError(null);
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

    // Desktop parity: paint product tiles as soon as bootstrap/products resolve.
    void fetchStreamingLearningPathProducts(audience, includeAbacusRef.current)
      .then((prods) => {
        if (prods.length) {
          setProducts(prods);
        }
      })
      .catch(() => {});

    // Soft fetch - uses in-flight coalesce + memory cache (no refresh bypass).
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
          initialLoadDoneRef.current = true;
        })
        .catch(() => {
          setPathsLoadError('Unable to load your programs. Check your connection and try again.');
        })
        .finally(() => {
          setPathFoldersLoading(false);
          setLoading(false);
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

      let finished = false;
      let cancelled = false;
      const task = InteractionManager.runAfterInteractions(() => {
        finished = true;
        if (cancelled) return;
        void refreshPathsData({ background: true });
      });
      return () => {
        cancelled = true;
        // Calling cancel() after the task already ran spam-warns:
        // "This task was already canceled."
        if (!finished) task.cancel();
      };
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

  // Tapping the My Programs pill in the bottom nav always returns to the
  // programs list, no matter how deep the user has drilled down.
  useTabPressReset(['learning-paths', 'learn'], resetBrowseState);

  const licensedProducts = useMemo(() => {
    // Both feeds are scoped to the current user. A partially populated
    // content feed must not hide licensed programs that have no content yet.
    const source = dedupeLicensedProductsByCatalog([...products, ...(licensedScope?.products || []).map((p) => ({
      productCode: p.productCode, productName: p.productName,
      classesFrom: undefined, classesTo: undefined,
      posterUrl: p.posterUrl, updatedAt: p.updatedAt,
    }))]);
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
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    }));
    return showAbacusInPrograms ? ordered : filterOutAbacusProducts(ordered);
  }, [products, licensedScope, showAbacusInPrograms]);

  const viswamItems = useMemo(() => filterOutAbacusLearningPathRows(items), [items]);

  const visibleProductCodes = useMemo(
    () => licensedProducts.map((product) => String(product.productCode || '').trim()).filter(Boolean),
    [licensedProducts],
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
        const licensedProduct = licensedProducts.find((product) =>
          productCodesMatchCatalog(
            group.code,
            product.productCode,
            product.productName,
            group.label,
          ),
        );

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
            posterUrl: licensedProduct?.posterUrl,
            posterCacheKey: licensedProduct?.updatedAt,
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
          posterUrl: licensedProduct?.posterUrl,
          posterCacheKey: licensedProduct?.updatedAt,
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

  const foldersPending = (loading || pathFoldersLoading) && productPathFolders.length === 0;

  const currentPathFolder = useMemo(
    () => folderById(productPathFolders, currentFolderId),
    [productPathFolders, currentFolderId],
  );

  const folderChildGroups = useMemo((): LearningPathTopicGroup[] => {
    if (!selectedProduct || !selectedUsesFolderTree) return [];
    return childFolders(productPathFolders, currentFolderId).map((folder) => {
      return {
        key: `folder::${folder._id}`,
        label: folder.name,
        subtitle: 'Learning folder',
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
          (audience === 'teacher' || audience === 'student' || audience === 'admin')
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
    // Leave Paths for the Abacus hub (admin / teacher / student).
    if (audience !== 'teacher' && audience !== 'student' && audience !== 'admin') return;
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
        (audience === 'teacher' || audience === 'student' || audience === 'admin')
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
    journeyIndex?: number,
  ) => (
    <PathsTopicCard
      key={grp.key}
      grp={grp}
      gradient={gradient}
      onPress={onPress}
      icon={icon}
      journeyIndex={journeyIndex}
    />
  );

  const previewModal = (
    <LearningPathPreviewModal
      preview={preview}
      loading={previewLoading}
      landscapePending={landscapePending}
      onClose={closePreview}
    />
  );

  if (pathsLoadError) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
        {selectedProduct ? renderBack('Programs', goProducts) : null}
        <View style={styles.header}>
          <Text style={[styles.pageTitle, themeStyles.pageTitle]}>
            {selectedProduct?.label || MY_CLASSES_LABEL}
          </Text>
          <Text style={[styles.pageSub, themeStyles.pageSub]}>{pathsLoadError}</Text>
          <Pressable accessibilityRole="button" onPress={() => void refreshPathsData({ force: true })}>
            <Text style={[styles.backText, themeStyles.backText]}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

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
              {selectedProduct.label} · Ready to continue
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
            {selectedProduct.label} · Choose where to continue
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
            {selectedProduct.label} · Choose a subject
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
        <View style={styles.folderHeroWrap}>
          <PathsFolderHero
            title={currentPathFolder.name}
            subtitle={`${selectedProduct.label} · Continue your journey`}
            gradient={catalog?.gradient}
          />
        </View>
        {folderContentPending ? (
          <LoadingView label="Loading videos…" variant="auto" />
        ) : (
          <FlatList
            data={folderChildGroups}
            refreshing={refreshing}
            onRefresh={() => void refreshPathsData({ force: true })}
            keyExtractor={(item) => item.key}
            contentContainerStyle={styles.list}
            ListFooterComponent={
              folderItems.length > 0 ? (
                <View style={styles.folderLessonsBlock}>
                  <View style={styles.folderLessonsHeading}>
                    <View>
                      <Text style={styles.folderLessonsKicker}>READY WHEN YOU ARE</Text>
                      <Text style={[styles.folderLessonsTitle, themeStyles.pageTitle]}>
                        Continue learning
                      </Text>
                    </View>
                    <View style={styles.folderLessonsIcon}>
                      <Ionicons name="play" size={16} color="#1A3557" />
                    </View>
                  </View>
                  {folderItems.map((item, index) => (
                    <PathsContentCard
                      key={String(item._id)}
                      row={item}
                      onOpen={openRow}
                      cinematic
                      lessonIndex={index}
                      gradient={catalog?.gradient}
                    />
                  ))}
                </View>
              ) : null
            }
            ListEmptyComponent={
              folderItems.length === 0 && folderChildGroups.length === 0 ? (
                <Text style={[styles.empty, themeStyles.empty]}>No content in this folder yet.</Text>
              ) : null
            }
            renderItem={({ item: grp, index }) =>
              renderGroupCard(
                grp,
                () => openPathFolder(grp.key),
                catalog?.gradient,
                'folder-open-outline',
                index,
              )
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
        <View style={styles.folderHeroWrap}>
          <PathsFolderHero
            title={selectedProduct.label}
            subtitle={
              (loading || pathFoldersLoading) &&
              (selectedProduct.itemCount ?? selectedProduct.items.length) === 0
                ? 'Preparing your learning journey…'
                : 'A guided pathway built around your program'
            }
            gradient={catalog?.gradient}
          />
        </View>
        <FlatList
          data={folderChildGroups}
          refreshing={refreshing}
          onRefresh={() => void refreshPathsData({ force: true })}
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
          renderItem={({ item: grp, index }) =>
            renderGroupCard(
              grp,
              () => openPathFolder(grp.key),
              catalog?.gradient,
              'folder-open-outline',
              index,
            )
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
          <Text style={[styles.pageSub, themeStyles.pageSub]}>No content available yet</Text>
        </View>
        <View style={styles.list}>
          <Text style={[styles.empty, themeStyles.empty]}>
            No content is available for your assignment yet. Refresh to check for new videos.
          </Text>
          <Pressable accessibilityRole="button" disabled={refreshing} onPress={() => void refreshPathsData({ force: true })}>
            <Text style={[styles.backText, themeStyles.backText]}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
          </Pressable>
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
              ? 'Preparing your learning space…'
              : 'Choose a class to continue'}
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
        refreshing={refreshing}
        onRefresh={() => void refreshPathsData({ force: true })}
        keyExtractor={(g) => g.code}
        contentContainerStyle={styles.list}
        {...LIST_PERF}
        ListHeaderComponent={
          <>
            {fromHomeStack ? renderBack('Home', exitToHome) : null}
            <LinearGradient
              colors={['#081525', '#142E4D', '#1B3F65']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.programsHero}
            >
              <View style={styles.heroOrbOne} pointerEvents="none" />
              <View style={styles.heroOrbTwo} pointerEvents="none" />
              <View style={styles.heroKicker}>
                <View style={styles.heroKickerDot} />
                <Text style={styles.heroKickerText}>SKILLHOUR LEARNING</Text>
              </View>
              <Text style={styles.heroTitle}>{MY_CLASSES_LABEL}</Text>
              <Text style={styles.heroSubtitle}>
                Your licensed learning universe, organised and ready to explore.
              </Text>
              <View style={styles.heroStatsRow}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>{productGroups.length}</Text>
                  <Text style={styles.heroStatLabel}>
                    {productGroups.length === 1 ? 'PROGRAM' : 'PROGRAMS'}
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatValue}>Ready</Text>
                  <Text style={styles.heroStatLabel}>YOUR LEARNING SPACE</Text>
                </View>
              </View>
            </LinearGradient>
            <View style={styles.collectionHeading}>
              <View>
                <Text style={[styles.collectionTitle, themeStyles.pageTitle]}>Your collection</Text>
                <Text style={[styles.collectionSub, themeStyles.pageSub]}>
                  Tap a program to continue your journey
                </Text>
              </View>
              <View style={styles.collectionIcon}>
                <Ionicons name="grid-outline" size={18} color={colors.accent} />
              </View>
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
    paddingTop: spacing['5'],
    paddingBottom: spacing['4'],
    gap: 7,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  pageSub: {
    fontSize: 14,
    lineHeight: 20,
  },
  backRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: layout.screenPadding,
    marginTop: spacing['2'],
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(184, 151, 58, 0.10)',
  },
  backText: {
    fontSize: 15,
    fontWeight: '700',
  },
  list: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 112,
  },
  directItemsBlock: {
    marginBottom: spacing['4'],
    gap: 10,
  },
  productCard: {
    minHeight: 226,
    padding: 18,
    marginBottom: 16,
    borderRadius: 24,
    backgroundColor: '#0B1F3A',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  productPoster: {
    position: 'absolute',
    top: 54,
    right: 18,
    width: 100,
    height: 68,
    opacity: 1,
  },
  productGlow: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    top: -100,
    right: -50,
    backgroundColor: 'rgba(246, 217, 141, 0.12)',
  },
  productTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  programBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(7,16,30,0.52)',
    borderWidth: 1,
    borderColor: 'rgba(246,217,141,0.28)',
  },
  programBadgeText: {
    color: '#F6D98D',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  productRoundArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  diagonalArrow: {
    transform: [{ rotate: '45deg' }],
  },
  productCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 54,
    zIndex: 2,
  },
  productIcon: {
    width: 50,
    height: 50,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  productTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  productSub: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 12.5,
    marginTop: 3,
  },
  exploreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
    zIndex: 2,
  },
  exploreText: {
    color: '#F6D98D',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  exploreLine: {
    height: 1,
    flex: 1,
    backgroundColor: 'rgba(246,217,141,0.3)',
  },
  topicCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  journeyCard: {
    minHeight: 104,
    paddingVertical: 18,
    paddingLeft: 20,
    borderRadius: 21,
    overflow: 'hidden',
    borderColor: 'rgba(212,175,90,0.2)',
  },
  journeyAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
  },
  topicIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  journeyStepBadge: {
    position: 'absolute',
    right: -7,
    bottom: -7,
    minWidth: 25,
    height: 25,
    paddingHorizontal: 4,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6D98D',
    borderWidth: 2,
    borderColor: '#1A3557',
  },
  journeyStepNumber: {
    color: '#1A3557',
    fontSize: 8,
    fontWeight: '900',
  },
  topicEyebrow: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
    marginBottom: 2,
  },
  topicTitle: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '900',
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
    padding: 15,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  itemIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: 'rgba(212, 175, 90, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 90, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    color: '#fff',
    fontSize: 15.5,
    fontWeight: '800',
    lineHeight: 20,
  },
  itemMeta: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 12,
    marginTop: 3,
  },
  folderLessonsBlock: {
    marginTop: 12,
    marginBottom: spacing['4'],
    gap: 13,
  },
  folderLessonsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  folderLessonsKicker: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  folderLessonsTitle: {
    color: '#fff',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.35,
    marginTop: 3,
  },
  folderLessonsIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6D98D',
  },
  lessonCard: {
    minHeight: 124,
    flexDirection: 'row',
    borderRadius: 21,
    overflow: 'hidden',
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: 'rgba(212,175,90,0.18)',
  },
  lessonArtwork: {
    width: 116,
    minHeight: 124,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  lessonArtworkOrb: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    top: -45,
    right: -40,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  lessonPlay: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6D98D',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  lessonArtworkNumber: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  lessonBody: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    justifyContent: 'center',
  },
  lessonEyebrow: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 5,
  },
  lessonTitle: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '800',
  },
  lessonMeta: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 10.5,
    marginTop: 4,
  },
  watchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  watchText: {
    color: '#F6D98D',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  cardBody: { flex: 1, gap: 2 },
  contentTypePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(212,175,90,0.12)',
    marginBottom: 2,
  },
  contentTypeText: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  programsHero: {
    minHeight: 270,
    marginTop: 10,
    marginBottom: 26,
    padding: 22,
    borderRadius: 28,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  heroOrbOne: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    top: -115,
    right: -65,
    backgroundColor: 'rgba(246,217,141,0.14)',
  },
  heroOrbTwo: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    bottom: -95,
    left: -40,
    backgroundColor: 'rgba(68,137,204,0.18)',
  },
  heroKicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  heroKickerDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F6D98D',
  },
  heroKickerText: {
    color: '#F6D98D',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 35,
    lineHeight: 40,
    fontWeight: '900',
    letterSpacing: -1.2,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.72)',
    maxWidth: 290,
    marginTop: 7,
    fontSize: 13,
    lineHeight: 19,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroStat: {
    flex: 1,
  },
  heroStatValue: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
  },
  heroStatLabel: {
    color: 'rgba(255,255,255,0.5)',
    marginTop: 2,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  heroDivider: {
    width: StyleSheet.hairlineWidth,
    height: 34,
    marginHorizontal: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  collectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  collectionTitle: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.35,
  },
  collectionSub: {
    fontSize: 12,
    marginTop: 3,
  },
  collectionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(184,151,58,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(184,151,58,0.2)',
  },
  folderHeroWrap: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: 12,
    paddingBottom: 20,
  },
  folderHero: {
    minHeight: 220,
    padding: 22,
    borderRadius: 27,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  folderHeroOrb: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    right: -70,
    top: -100,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  folderHeroBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(7,16,30,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(246,217,141,0.3)',
  },
  folderHeroBadgeText: {
    color: '#F6D98D',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.15,
  },
  folderHeroTitle: {
    color: '#fff',
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '900',
    letterSpacing: -0.7,
  },
  folderHeroSubtitle: {
    color: 'rgba(255,255,255,0.76)',
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 6,
  },
  folderHeroHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 18,
    paddingTop: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  folderHeroHintText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '700',
  },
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
