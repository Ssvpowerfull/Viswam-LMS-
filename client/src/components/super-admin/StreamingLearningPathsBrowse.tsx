import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  PlayCircle,
  Search,
  Tv,
  type LucideIcon,
} from "lucide-react";
import type { Product } from "@/lib/products";
import {
  groupLearningPathsByChapter,
  groupLearningPathsByClass,
  groupLearningPathsByProduct,
  groupLearningPathsBySubject,
  groupLearningPathsByTopic,
  learningPathSegmentGrouping,
  learningPathSubjectName,
  splitSubjectContentByChapter,
  type LearningPathContentRow,
  type LearningPathTopicGroup,
} from "@/lib/learning-path-groups";
import {
  learningPathContentDisplayKind,
  learningPathContentTypeLabel,
  type LearningPathContentDisplayKind,
  type LearningPathItem,
} from "@/lib/learning-path-content";
import { matchPlatformProduct } from "@/lib/desktop/dashboard-tiles";
import { findProductGroupByCatalogCode, resolveProductGroupCatalogCode } from "@/lib/product-catalog-match";
import { extractLessonSequenceNumber, extractPeriodNumber, sortLearningPathContentRows } from "@/lib/catalog-order";
import { cn } from "@/lib/utils";
import {
  fetchLicensedPathTopicFolders,
  type LicensedPathTopicFolder,
} from "@/lib/licensed-path-topic-folders";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";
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
} from "@/lib/super-admin/paths-folder-tree";
import { scopeFilterProductBrowse, filterBrowseProductGroups } from "@/lib/paths-browse-scope";
import type { TeacherProductScope } from "@/lib/teacher-api";
import {
  abacusPathBrowseRows,
  isAbacusProductRef,
} from "@/lib/abacus-product";

/** Centered loader for My Programs / product browse screens. */
export function ProgramsBrowseLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="streaming-browse-loading flex min-h-[min(70dvh,520px)] flex-1 flex-col items-center justify-center gap-3 py-16">
      <Loader2
        className="h-9 w-9 animate-spin"
        style={{ color: "var(--m-accent)" }}
        aria-hidden
      />
      <p className="text-sm" style={{ color: "var(--m-text-muted)" }} role="status">
        {label}
      </p>
    </div>
  );
}

type Props = {
  items: LearningPathContentRow[];
  products: Product[];
  onOpen: (row: LearningPathContentRow) => void;
  className?: string;
  /** Admin/teacher use class → subject → chapter drill-down; super-admin paths use topic drill-down. */
  drillDown?: "class" | "topic";
  showSearch?: boolean;
  productsPanelTitle?: string;
  productsPanelSubtitle?: string;
  /** Mobile / desktop tab — catalog gradient product cards. */
  mobileLayout?: boolean;
  /** Deep-link from home My Programs rail. */
  initialProductCode?: string;
  /** Keep licensed products visible even with no content (e.g. Abacus hub). */
  keepEmptyProducts?: boolean;
  /** Return true to handle navigation externally (skip drill-down). */
  onSelectProduct?: (productCode: string) => boolean;
  /**
   * Keep the dashboard/programs URL in sync with the open program (`product=` query).
   * Pass `null` when returning to the all-programs list so a stale deep-link cannot
   * reopen the wrong program after video/focus catalog refresh.
   */
  onProductCodeChange?: (productCode: string | null) => void;
  /** Show centered loading state inside the browse shell. */
  loading?: boolean;
  loadingLabel?: string;
  /** Load super-admin path folders for My Programs browse (admin / teacher / student). */
  pathsAudience?: "admin" | "teacher" | "student";
  /** Licensed class slots — limits visible folders to assigned classes. */
  licensedScope?: TeacherProductScope | null;
  /** Include rows stripped from `items` (e.g. Abacus) when matching path folders to products. */
  folderReferenceItems?: LearningPathContentRow[];
};

function rowToLearningPathItem(row: LearningPathContentRow): LearningPathItem {
  return {
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  };
}

const CONTENT_KIND_ICONS: Record<LearningPathContentDisplayKind, LucideIcon> = {
  ott: Tv,
  video: PlayCircle,
  spreadsheet: FileSpreadsheet,
  pdf: FileText,
  document: FileText,
  content: Layers,
};

function itemMeta(row: LearningPathContentRow): { icon: LucideIcon; label: string } {
  const subject = learningPathSubjectName(row);
  const item = rowToLearningPathItem(row);
  const kind = learningPathContentDisplayKind(item);
  const typeLabel = learningPathContentTypeLabel(item);

  if (kind !== "content") {
    return {
      icon: CONTENT_KIND_ICONS[kind],
      label: subject ? `${subject} · ${typeLabel}` : typeLabel,
    };
  }

  const classNum = row.classNumber ? `Class ${row.classNumber}` : "";
  return {
    icon: Layers,
    label: [classNum, subject].filter(Boolean).join(" · ") || typeLabel,
  };
}

function folderGroupsAtLevel(
  folders: LicensedPathTopicFolder[],
  parentId: string | null,
  items: LearningPathContentRow[],
): LearningPathTopicGroup[] {
  return childFolders(folders, parentId).map((folder) => {
    const videoCount = countItemsInFolderTree(items, folders, folder._id);
    return {
      key: `folder::${folder._id}`,
      label: folder.name,
      subtitle: folderSubtitle(folder._id, folders, videoCount),
      items: [],
    };
  });
}

function secondLevelGroups(
  items: LearningPathContentRow[],
  drillDown: "class" | "topic",
): LearningPathTopicGroup[] {
  return drillDown === "topic" ? groupLearningPathsByTopic(items) : groupLearningPathsByClass(items);
}

function GroupList({
  groups,
  emptyMessage,
  onSelect,
  icon = "class",
  mobileLayout,
  productCode,
  productLabel,
}: {
  groups: LearningPathTopicGroup[];
  emptyMessage: string;
  onSelect: (key: string) => void;
  icon?: "class" | "subject" | "chapter" | "folder";
  mobileLayout?: boolean;
  productCode?: string;
  productLabel?: string;
}) {
  if (!groups.length) {
    return <p className="streaming-empty">{emptyMessage}</p>;
  }
  const catalog = mobileLayout ? matchPlatformProduct(productCode, productLabel) : null;
  const topicGradient = catalog?.gradient;

  return (
    <div className="space-y-2">
      {groups.map((grp) => (
        <button
          key={grp.key}
          type="button"
          className={cn("w-full", mobileLayout ? "streaming-mobile-topic-card" : "streaming-card")}
          onClick={() => onSelect(grp.key)}
        >
          <span
            className={cn(
              mobileLayout ? "streaming-mobile-topic-icon" : "streaming-card-icon",
              icon !== "class" && !mobileLayout && "streaming-card-icon--topic",
            )}
            style={mobileLayout && topicGradient ? { background: topicGradient } : undefined}
          >
            {icon === "class" ? (
              <Layers className="h-5 w-5 text-white" />
            ) : icon === "folder" ? (
              <FolderOpen className="h-5 w-5 text-white" />
            ) : (
              <BookOpen className="h-5 w-5 text-white" />
            )}
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="streaming-card-title block">{grp.label}</span>
            <span className="streaming-card-sub block">{grp.subtitle}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--streaming-muted)]" />
        </button>
      ))}
    </div>
  );
}

function ProductBrowseCard({
  code,
  label,
  classCount,
  itemCount,
  onSelect,
  folderMode,
  abacusHub,
  statsLoading,
}: {
  code: string;
  label: string;
  classCount: number;
  itemCount: number;
  onSelect: () => void;
  folderMode?: boolean;
  abacusHub?: boolean;
  statsLoading?: boolean;
}) {
  const catalog = matchPlatformProduct(code, label);
  const Icon: LucideIcon = catalog?.icon ?? Layers;
  const gradient = catalog?.gradient ?? "linear-gradient(135deg, #0B1F3A 0%, #153456 100%)";

  let subtitle: string;
  if (statsLoading && folderMode) {
    subtitle = "Loading folders…";
  } else if (abacusHub) {
    if (classCount > 0) {
      subtitle = `Open Abacus hub · ${classCount} folder${classCount === 1 ? "" : "s"} · ${itemCount} item${itemCount === 1 ? "" : "s"}`;
    } else if (itemCount > 0) {
      subtitle = `Open Abacus hub · ${itemCount} item${itemCount === 1 ? "" : "s"}`;
    } else {
      subtitle = "Open Abacus hub";
    }
  } else if (folderMode) {
    subtitle = `${classCount} folder${classCount === 1 ? "" : "s"} · ${itemCount} item${itemCount === 1 ? "" : "s"}`;
  } else {
    subtitle = `${classCount} class${classCount === 1 ? "" : "es"} · ${itemCount} item${itemCount === 1 ? "" : "s"}`;
  }
  const statLabels = subtitle.split(" · ");

  return (
    <button type="button" className="streaming-mobile-product-card streaming-program-card w-full" onClick={onSelect}>
      <span className="streaming-mobile-product-icon" style={{ background: gradient }}>
        <Icon className="h-6 w-6 text-white" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="streaming-program-card-kicker">{folderMode ? "Learning path" : "Program"}</span>
        <span className="streaming-card-title block">{label}</span>
        <span className="streaming-card-sub streaming-program-card-sub block">{subtitle}</span>
        <span className="streaming-program-card-meta" aria-hidden="true">
          {statLabels.map((stat) => (
            <span key={stat}>{stat}</span>
          ))}
        </span>
      </span>
      <span className="streaming-program-card-arrow">
        <ChevronRight className="h-5 w-5" />
      </span>
    </button>
  );
}

/** Classes stay in the left pane and videos stay in the right pane on the desktop app. */
function ClassVideoLayout({
  sideBySide,
  classLabel,
  classes,
  videos,
  empty,
}: {
  sideBySide: boolean;
  classLabel: string;
  classes: ReactNode;
  videos: ReactNode | null;
  empty?: ReactNode;
}) {
  if (sideBySide && videos) {
    return (
      <div className="streaming-browse-split">
        <section className="streaming-browse-pane">
          <p className="streaming-pane-label">{classLabel}</p>
          {classes}
        </section>
        <section className="streaming-browse-pane">
          <p className="streaming-pane-label">Videos</p>
          {videos}
        </section>
      </div>
    );
  }

  return (
    <>
      {classes}
      {videos ? <div className={classes ? "mt-4" : undefined}>{videos}</div> : null}
      {!classes && !videos ? empty : null}
    </>
  );
}

function ItemList({
  rows,
  onOpen,
}: {
  rows: LearningPathContentRow[];
  onOpen: (row: LearningPathContentRow) => void;
}) {
  const sortedRows = useMemo(() => sortLearningPathContentRows(rows), [rows]);

  if (!sortedRows.length) {
    return <p className="streaming-empty">No content here yet.</p>;
  }
  return (
    <div className="space-y-2">
      {sortedRows.map((row, index) => {
        const meta = itemMeta(row);
        const Icon = meta.icon;
        const order =
          typeof row.catalogOrder === "number" && row.catalogOrder > 0
            ? row.catalogOrder
            : extractPeriodNumber(row.title) ??
              extractPeriodNumber(row.chapter) ??
              extractLessonSequenceNumber(row.title) ??
              extractLessonSequenceNumber(row.chapter) ??
              index + 1;
        return (
          <button
            key={row._id}
            type="button"
            className="streaming-item-card w-full text-left"
            onClick={() => onOpen(row)}
          >
            <span className="streaming-order-badge">#{order}</span>
            <span className="streaming-item-icon">
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="streaming-card-title streaming-item-title block">
                {row.title || "Untitled"}
              </span>
              <span className="streaming-card-sub block">{meta.label}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--streaming-muted)]" />
          </button>
        );
      })}
    </div>
  );
}

export function StreamingLearningPathsBrowse({
  items,
  products,
  onOpen,
  className,
  drillDown = "class",
  showSearch = false,
  productsPanelTitle = "Learning paths",
  productsPanelSubtitle = "Choose a program, then class, subject, and chapter",
  mobileLayout = false,
  initialProductCode,
  keepEmptyProducts = false,
  onSelectProduct,
  onProductCodeChange,
  loading = false,
  loadingLabel,
  pathsAudience,
  licensedScope = null,
  folderReferenceItems,
}: Props) {
  /** School My Programs — Super Admin Paths folders only (no class/subject/chapter tree). */
  const pathsOnlyBrowse = Boolean(pathsAudience);
  // Seed from URL deep-link so the all-programs grid never flashes before folders.
  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(
    () => String(initialProductCode || "").trim() || null,
  );
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [selectedChapterKey, setSelectedChapterKey] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [allPathFolders, setAllPathFolders] = useState<LicensedPathTopicFolder[]>([]);
  const [pathFoldersLoading, setPathFoldersLoading] = useState(false);
  const [foldersError, setFoldersError] = useState("");
  const [foldersReload, setFoldersReload] = useState(0);
  const [query, setQuery] = useState("");
  /** User backed out of a ?product= deep-link — don't re-apply until the query changes. */
  const deepLinkDismissedRef = useRef(false);
  /** Last deep-link program we applied — skip re-applying on catalog refresh. */
  const appliedDeepLinkRef = useRef<string | null>(String(initialProductCode || "").trim() || null);

  useEffect(() => {
    if (!pathsAudience) {
      setAllPathFolders([]);
      setPathFoldersLoading(false);
      return;
    }
    let cancelled = false;
    const loadFolders = () => {
      setPathFoldersLoading(true);
      void fetchLicensedPathTopicFolders(pathsAudience)
        .then((rows) => {
          if (cancelled) return;
          setAllPathFolders(rows);
          setFoldersError("");
        })
        .catch((err: unknown) => {
          // folders from an earlier good load stay in place; the banner says the refresh failed
          if (!cancelled) setFoldersError(loadErrorMessage(err, "program folders"));
        })
        .finally(() => {
          if (!cancelled) setPathFoldersLoading(false);
        });
    };
    loadFolders();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadFolders();
    };
    window.addEventListener("focus", loadFolders);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", loadFolders);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pathsAudience, foldersReload]);

  const abacusReferenceRows = folderReferenceItems ?? items;

  const visibleProductCodes = useMemo(
    () => products.map((product) => String(product.code || "").trim()).filter(Boolean),
    [products],
  );

  const showAbacusInPrograms = useMemo(
    () => products.some((p) => isAbacusProductRef(p.code, p.name)),
    [products],
  );

  const productGroups = useMemo(() => {
    const groups = groupLearningPathsByProduct(items, products, {
      keepEmpty: pathsOnlyBrowse ? true : keepEmptyProducts,
    }).map((group) => {
        const isAbacusGroup = isAbacusProductRef(group.code, group.label);
        const abacusRows = isAbacusGroup
          ? abacusPathBrowseRows(abacusReferenceRows, pathsOnlyBrowse)
          : [];
        const productFoldersRaw = pathsOnlyBrowse
          ? foldersForBrowseProduct(allPathFolders, group.code, group.label, visibleProductCodes)
          : pathsAudience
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
        // folders failed to load: keep the licensed videos counted instead of emptying the program
        const foldersUnknown = pathsOnlyBrowse && productFolders.length === 0 && Boolean(foldersError);
        const browseItems = isAbacusGroup
          ? abacusRows
          : pathsOnlyBrowse
            ? productFolders.length > 0
              ? itemsInFolders
              : foldersUnknown
                ? scopedGroupItems
                : []
            : group.items;
        const usesFolders = productFolders.length > 0;
        const browseStats = pathsOnlyBrowse
          ? {
              rootFolderCount: productFolders.filter((folder) => !folderParentId(folder)).length,
              totalFolderCount: productFolders.length,
              itemCount: countItemsInProductFolders(scopedGroupItems, productFolders),
            }
          : null;
        const subCount = usesFolders
          ? browseStats?.rootFolderCount ?? childFolders(productFolders, null).length
          : secondLevelGroups(group.items, drillDown).length;
        const inFolderItemCount = pathsOnlyBrowse
          ? countItemsInProductFolders(scopedGroupItems, productFolders)
          : 0;
        const itemCount = isAbacusGroup
          ? abacusRows.length
          : pathsOnlyBrowse
            ? foldersUnknown
              ? scopedGroupItems.length
              : inFolderItemCount
            : group.items.length;
        return {
          ...group,
          items: browseItems,
          subCount,
          usesFolders,
          productFolders,
          folderCount: productFolders.length,
          itemCount,
        };
      });
    return pathsOnlyBrowse
      ? filterBrowseProductGroups(groups, {
          keepLicensedCodes: [
            ...products.map((p) => String(p.code || "")),
            ...(licensedScope?.products || []).map((p) => String(p.productCode || "")),
          ].filter((code) => showAbacusInPrograms || !isAbacusProductRef(code)),
          keepAbacusEmpty: showAbacusInPrograms,
        })
      : groups;
  }, [
      items,
      products,
      drillDown,
      keepEmptyProducts,
      allPathFolders,
      pathsAudience,
      abacusReferenceRows,
      pathsOnlyBrowse,
      visibleProductCodes,
      licensedScope,
      showAbacusInPrograms,
      foldersError,
    ]);

  useEffect(() => {
    deepLinkDismissedRef.current = false;
    appliedDeepLinkRef.current = null;
  }, [initialProductCode]);

  useEffect(() => {
    const code = String(initialProductCode || "").trim();
    if (!code || deepLinkDismissedRef.current) return;

    const resolved =
      productGroups.length > 0
        ? (resolveProductGroupCatalogCode(code, productGroups) ?? code)
        : code;

    // Same deep-link already applied — keep folder/topic drill-down across catalog refresh
    // (focus after closing a video must not jump to another program or wipe the folder).
    if (
      appliedDeepLinkRef.current === resolved ||
      appliedDeepLinkRef.current === code
    ) {
      if (productGroups.length) {
        setSelectedProductCode((prev) => (prev === resolved ? prev : resolved));
      }
      return;
    }

    appliedDeepLinkRef.current = resolved;
    setSelectedProductCode(resolved);
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
  }, [initialProductCode, productGroups]);

  const selectProduct = (code: string) => {
    if (onSelectProduct?.(code)) return;
    deepLinkDismissedRef.current = false;
    appliedDeepLinkRef.current = code;
    setSelectedProductCode(code);
    setCurrentFolderId(null);
    setQuery("");
    onProductCodeChange?.(code);
  };

  const selectedProduct = useMemo(
    () =>
      selectedProductCode
        ? findProductGroupByCatalogCode(selectedProductCode, productGroups)
        : null,
    [productGroups, selectedProductCode],
  );

  const productPathFolders = useMemo(
    () =>
      selectedProduct && selectedProduct.usesFolders
        ? (selectedProduct.productFolders as LicensedPathTopicFolder[])
        : [],
    [selectedProduct],
  );

  const currentPathFolder = useMemo(
    () => folderById(productPathFolders, currentFolderId),
    [productPathFolders, currentFolderId],
  );

  const folderChildGroups = useMemo(() => {
    if (!selectedProduct || !selectedProduct.usesFolders) return [];
    return folderGroupsAtLevel(productPathFolders, currentFolderId, selectedProduct.items);
  }, [selectedProduct, productPathFolders, currentFolderId]);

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

  const q = query.trim().toLowerCase();

  const filteredFolderGroups = useMemo(() => {
    if (!q) return folderChildGroups;
    return folderChildGroups.filter(
      (grp) => grp.label.toLowerCase().includes(q) || grp.subtitle.toLowerCase().includes(q),
    );
  }, [folderChildGroups, q]);

  const selectedUsesFolderTree = Boolean(selectedProduct?.usesFolders);
  const browseClassTree =
    Boolean(selectedProduct) && !pathsOnlyBrowse && drillDown === "class";
  const browseTopicTree =
    Boolean(selectedProduct) && !pathsOnlyBrowse && drillDown === "topic";

  const subGroups = useMemo(() => {
    if (!selectedProduct) return [];
    if (pathsOnlyBrowse && !selectedUsesFolderTree) {
      return groupLearningPathsByClass(selectedProduct.items);
    }
    return secondLevelGroups(selectedProduct.items, drillDown);
  }, [selectedProduct, drillDown, pathsOnlyBrowse, selectedUsesFolderTree]);

  const selectedClass = useMemo(
    () => subGroups.find((t) => t.key === selectedGroupKey) ?? null,
    [subGroups, selectedGroupKey],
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
        : "chapter",
    [selectedProduct],
  );
  const segmentSingular = segmentGrouping === "unit" ? "unit" : "chapter";
  const segmentPlural = segmentGrouping === "unit" ? "units" : "chapters";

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

  const selectedTopicGroup = useMemo(
    () => subGroups.find((t) => t.key === selectedGroupKey) ?? null,
    [subGroups, selectedGroupKey],
  );

  const filteredProducts = useMemo(() => {
    if (!q) return productGroups;
    return productGroups.filter(
      (g) => g.label.toLowerCase().includes(q) || g.code.toLowerCase().includes(q),
    );
  }, [productGroups, q]);

  const filteredSubGroups = useMemo(() => {
    if (!q) return subGroups;
    return subGroups.filter(
      (t) => t.label.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q),
    );
  }, [subGroups, q]);

  const subLabel = browseClassTree ? "class" : "topic";
  const subLabelPlural = browseClassTree ? "classes" : "topics";

  const goProducts = () => {
    deepLinkDismissedRef.current = true;
    appliedDeepLinkRef.current = null;
    setSelectedProductCode(null);
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
    setQuery("");
    onProductCodeChange?.(null);
  };

  const goClasses = () => {
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setCurrentFolderId(null);
    setQuery("");
  };

  const goFolderParent = () => {
    if (currentPathFolder) {
      setCurrentFolderId(folderParentId(currentPathFolder));
    } else {
      goProducts();
      return;
    }
    setQuery("");
  };

  const openPathFolder = (folderKey: string) => {
    const id = folderKey.replace(/^folder::/, "");
    setCurrentFolderId(id || null);
    setQuery("");
  };

  const goSubjects = () => {
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setQuery("");
  };

  const goChapters = () => {
    setSelectedChapterKey(null);
    setQuery("");
  };

  const renderSearch = (placeholder: string) => (
    <div className="relative mb-4">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--streaming-muted)]" />
      <input
        className="streaming-search pl-10"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );

  const shellClass = cn("viswam-streaming-scope p-4 sm:p-6", className);

  const awaitingInitialData =
    loading && filteredProducts.length === 0 && !selectedProduct && items.length === 0;

  // Deep-linked from home (?product=) — wait for catalog/folders instead of flashing all programs.
  const awaitingDeepLinkProduct =
    Boolean(selectedProductCode) &&
    !selectedProduct &&
    !deepLinkDismissedRef.current &&
    (loading || pathFoldersLoading || productGroups.length === 0);

  if (awaitingInitialData || awaitingDeepLinkProduct) {
    return (
      <div className={shellClass}>
        <ProgramsBrowseLoading label={loadingLabel || `Loading ${productsPanelTitle.toLowerCase()}…`} />
      </div>
    );
  }

  // Path folders: inside a folder → subfolders + videos
  if (
    selectedProduct &&
    selectedUsesFolderTree &&
    currentFolderId &&
    currentPathFolder
  ) {
    const backLabel =
      folderById(productPathFolders, folderParentId(currentPathFolder))?.name ||
      selectedProduct.label;
    const folderVideos = folderItems.length > 0 ? <ItemList rows={folderItems} onOpen={onOpen} /> : null;
    const folderClasses =
      filteredFolderGroups.length > 0 ? (
        <GroupList
          groups={filteredFolderGroups}
          emptyMessage="No subfolders here."
          onSelect={openPathFolder}
          icon="folder"
          mobileLayout={mobileLayout}
          productCode={selectedProduct.code}
          productLabel={selectedProduct.label}
        />
      ) : null;
    return (
      <div className={cn(shellClass, "streaming-detail-screen")}>
        <button type="button" className="streaming-back mb-4 shrink-0" onClick={goFolderParent}>
          <ChevronLeft className="h-4 w-4" />
          {backLabel}
        </button>
        <div className="mb-4 shrink-0 space-y-1">
          <h2 className="streaming-page-title streaming-detail-heading">{currentPathFolder.name}</h2>
          <p className="streaming-page-sub streaming-detail-heading">
            {folderSubtitle(
              currentPathFolder._id,
              productPathFolders,
              countItemsInFolderTree(selectedProduct.items, productPathFolders, currentPathFolder._id),
            )}{" "}
            · {selectedProduct.label}
          </p>
        </div>
        {showSearch ? renderSearch("Search folders…") : null}
        <div className="streaming-browse-body">
          {pathFoldersLoading && !folderClasses && !folderVideos ? (
            <ProgramsBrowseLoading label="Loading folders…" />
          ) : (
            <ClassVideoLayout
              sideBySide={Boolean(mobileLayout && folderClasses && folderVideos)}
              classLabel="Folders"
              classes={folderClasses}
              videos={folderVideos}
              empty={<p className="streaming-empty">No content in this folder yet.</p>}
            />
          )}
        </div>
      </div>
    );
  }

  // Path folders: product → root folders
  if (selectedProduct && selectedUsesFolderTree && !currentFolderId) {
    const rootVideos = pathsOnlyBrowse ? selectedProduct.items : unassignedProductItems;
    const classList =
      filteredFolderGroups.length > 0 ? (
        <GroupList
          groups={filteredFolderGroups}
          emptyMessage="No folders for this program yet."
          onSelect={openPathFolder}
          icon="class"
          mobileLayout={mobileLayout}
          productCode={selectedProduct.code}
          productLabel={selectedProduct.label}
        />
      ) : null;
    const videoList = rootVideos.length > 0 ? <ItemList rows={rootVideos} onOpen={onOpen} /> : null;
    return (
      <div className={cn(shellClass, "streaming-detail-screen")}>
        <button type="button" className="streaming-back mb-4 shrink-0" onClick={goProducts}>
          <ChevronLeft className="h-4 w-4" />
          {mobileLayout ? productsPanelTitle : "Programs"}
        </button>
        <div className="mb-4 shrink-0 space-y-1">
          <h2 className="streaming-page-title streaming-detail-heading">{selectedProduct.label}</h2>
          <p className="streaming-page-sub streaming-detail-heading">
            {productBrowseStatsSubtitle(
              folderChildGroups.length,
              selectedProduct.itemCount ?? selectedProduct.items.length,
            )}
          </p>
        </div>
        {showSearch ? renderSearch("Search folders…") : null}
        <div className="streaming-browse-body">
          {pathFoldersLoading && !classList && !videoList ? (
            <ProgramsBrowseLoading label="Loading folders…" />
          ) : (
            <ClassVideoLayout
              sideBySide={Boolean(mobileLayout && classList && videoList)}
              classLabel="Classes"
              classes={classList}
              videos={videoList}
              empty={
                <p className="streaming-empty">
                  {q ? "No folders match your search." : "No folders for this program yet."}
                </p>
              }
            />
          )}
        </div>
      </div>
    );
  }

  // My Programs — folders from Super Admin Paths only (no loose content fallback).
  if (pathsOnlyBrowse && selectedProduct && !selectedUsesFolderTree) {
    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goProducts}>
          <ChevronLeft className="h-4 w-4" />
          {mobileLayout ? productsPanelTitle : "Programs"}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedProduct.label}</h2>
          <p className="streaming-page-sub">
            {pathFoldersLoading ? "Loading folders…" : foldersError ? "Folders could not be loaded" : "No folders for this program yet"}
          </p>
        </div>
        {pathFoldersLoading ? (
          <ProgramsBrowseLoading label="Loading folders…" />
        ) : foldersError ? (
          <LoadError message={foldersError} onRetry={() => setFoldersReload((n) => n + 1)} />
        ) : (
          <p className="streaming-empty">
            No folders for this program yet. Set up folders in Super Admin → Paths. Use class labels
            in folder names (e.g. Class 6 → Topic 1).
          </p>
        )}
      </div>
    );
  }

  if (browseClassTree && selectedChapter && selectedSubject && selectedClass && selectedProduct) {
    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goChapters}>
          <ChevronLeft className="h-4 w-4" />
          {selectedSubject.label}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedChapter.label}</h2>
          <p className="streaming-page-sub">
            {selectedClass.label} · {selectedSubject.label} · {selectedProduct.label}
          </p>
        </div>
        <ItemList rows={selectedChapter.items} onOpen={onOpen} />
      </div>
    );
  }

  // Class drill-down: subject → chapters (or direct items when no chapter names)
  if (browseClassTree && selectedSubject && selectedClass && selectedProduct && !selectedChapter) {
    const { directItems, chapterGroups: subjectChapterGroups } =
      subjectContentSplit ?? { directItems: [], chapterGroups: [] };

    if (subjectChapterGroups.length === 0) {
      return (
        <div className={shellClass}>
          <button type="button" className="streaming-back mb-4" onClick={goSubjects}>
            <ChevronLeft className="h-4 w-4" />
            {selectedClass.label}
          </button>
          <div className="mb-4 space-y-1">
            <h2 className="streaming-page-title">{selectedSubject.label}</h2>
            <p className="streaming-page-sub">
              {directItems.length} item{directItems.length === 1 ? "" : "s"} · {selectedProduct.label}
            </p>
          </div>
          <ItemList rows={directItems} onOpen={onOpen} />
        </div>
      );
    }

    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goSubjects}>
          <ChevronLeft className="h-4 w-4" />
          {selectedClass.label}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedSubject.label}</h2>
          <p className="streaming-page-sub">
            {subjectChapterGroups.length} {subjectChapterGroups.length === 1 ? segmentSingular : segmentPlural}
            {directItems.length > 0
              ? ` · ${directItems.length} lesson${directItems.length === 1 ? "" : "s"}`
              : ""}
            {" · "}
            {selectedProduct.label}
          </p>
        </div>
        <GroupList
          groups={subjectChapterGroups}
          emptyMessage={`No ${segmentPlural} for this subject yet.`}
          onSelect={setSelectedChapterKey}
          icon="chapter"
          mobileLayout={mobileLayout}
          productCode={selectedProduct.code}
          productLabel={selectedProduct.label}
        />
        {directItems.length > 0 ? (
          <div className="mt-4">
            <ItemList rows={directItems} onOpen={onOpen} />
          </div>
        ) : null}
      </div>
    );
  }

  if (browseClassTree && selectedClass && selectedProduct) {
    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goClasses}>
          <ChevronLeft className="h-4 w-4" />
          {selectedProduct.label}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedClass.label}</h2>
          <p className="streaming-page-sub">
            {subjectGroups.length} subject{subjectGroups.length === 1 ? "" : "s"} ·{" "}
            {selectedProduct.label}
          </p>
        </div>
        <GroupList
          groups={subjectGroups}
          emptyMessage="No subjects in this class yet."
          onSelect={setSelectedSubjectKey}
          icon="subject"
          mobileLayout={mobileLayout}
          productCode={selectedProduct.code}
          productLabel={selectedProduct.label}
        />
      </div>
    );
  }

  if (browseTopicTree && selectedTopicGroup && selectedProduct) {
    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goClasses}>
          <ChevronLeft className="h-4 w-4" />
          {selectedProduct.label}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedTopicGroup.label}</h2>
          <p className="streaming-page-sub">
            {selectedTopicGroup.subtitle} · {selectedProduct.label}
          </p>
        </div>
        <ItemList rows={selectedTopicGroup.items} onOpen={onOpen} />
      </div>
    );
  }

  if ((browseClassTree || browseTopicTree) && selectedProduct) {
    return (
      <div className={shellClass}>
        <button type="button" className="streaming-back mb-4" onClick={goProducts}>
          <ChevronLeft className="h-4 w-4" />
          {mobileLayout ? productsPanelTitle : "Programs"}
        </button>
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">{selectedProduct.label}</h2>
          <p className="streaming-page-sub">
            {subGroups.length} {subGroups.length === 1 ? subLabel : subLabelPlural} ·{" "}
            {selectedProduct.items.length} item{selectedProduct.items.length === 1 ? "" : "s"}
          </p>
        </div>
        {showSearch ? renderSearch(`Search ${subLabelPlural}`) : null}
        {filteredSubGroups.length === 0 ? (
          selectedProduct.items.length > 0 ? (
            <ItemList rows={selectedProduct.items} onOpen={onOpen} />
          ) : (
            <p className="streaming-empty">
              {q
                ? `No ${subLabelPlural} match your search.`
                : `No ${subLabelPlural} for this program yet.`}
            </p>
          )
        ) : (
          <GroupList
            groups={filteredSubGroups}
            emptyMessage={`No ${subLabelPlural} for this program yet.`}
            onSelect={setSelectedGroupKey}
            icon="class"
            mobileLayout={mobileLayout}
            productCode={selectedProduct.code}
            productLabel={selectedProduct.label}
          />
        )}
      </div>
    );
  }

  return (
    <div className={shellClass}>
      <div className="mb-4 space-y-1">
        <h2 className="streaming-page-title">{productsPanelTitle}</h2>
        <p className="streaming-page-sub">{productsPanelSubtitle}</p>
      </div>
      {foldersError ? (
        <LoadError className="mb-4" message={foldersError} onRetry={() => setFoldersReload((n) => n + 1)} />
      ) : null}
      {showSearch ? renderSearch("Search products…") : null}
      <div className={cn("space-y-2", mobileLayout && "streaming-program-grid")}>
        {filteredProducts.length === 0 ? (
          <p className="streaming-empty">
            {items.length
              ? q
                ? "No programs match your search."
                : mobileLayout
                  ? "No programs with content yet."
                  : "No programs with content yet."
              : mobileLayout
                ? "No products licensed for your school yet."
                : "Add videos in Manage library to build your catalog."}
          </p>
        ) : mobileLayout ? (
          filteredProducts.map((group) => (
            <ProductBrowseCard
              key={group.code}
              code={group.code}
              label={group.label}
              classCount={group.subCount}
              itemCount={group.itemCount ?? group.items.length}
              folderMode={pathsOnlyBrowse || group.usesFolders}
              abacusHub={isAbacusProductRef(group.code, group.label) && !!onSelectProduct}
              statsLoading={pathsOnlyBrowse && pathFoldersLoading}
              onSelect={() => selectProduct(group.code)}
            />
          ))
        ) : (
          filteredProducts.map((group) => (
            <button
              key={group.code}
              type="button"
              className="streaming-card w-full"
              onClick={() => selectProduct(group.code)}
            >
              <span className="streaming-card-icon">
                <Layers className="h-5 w-5 text-white" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="streaming-card-title block">{group.label}</span>
                <span className="streaming-card-sub block">
                  {pathsOnlyBrowse && pathFoldersLoading
                    ? "Loading folders…"
                    : pathsOnlyBrowse || group.usesFolders
                      ? productBrowseStatsSubtitle(
                          group.subCount,
                          group.itemCount ?? group.items.length,
                        )
                      : `${group.subCount} ${group.subCount === 1 ? subLabel : subLabelPlural} · ${group.items.length} item${group.items.length === 1 ? "" : "s"}`}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--streaming-muted)]" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}
