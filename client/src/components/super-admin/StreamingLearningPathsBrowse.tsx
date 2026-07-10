import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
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
import { matchPlatformProduct } from "@/lib/desktop/dashboard-tiles";
import { findProductGroupByCatalogCode, resolveProductGroupCatalogCode } from "@/lib/product-catalog-match";
import { extractLessonSequenceNumber, extractPeriodNumber, sortByCatalogOrder } from "@/lib/catalog-order";
import { cn } from "@/lib/utils";

/** Centered loader for My Programs / product browse screens. */
export function ProgramsBrowseLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-[min(70dvh,520px)] flex-1 flex-col items-center justify-center gap-3 py-16">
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
  /** Show centered loading state inside the browse shell. */
  loading?: boolean;
  loadingLabel?: string;
};

function itemMeta(row: LearningPathContentRow): { icon: typeof PlayCircle; label: string } {
  const channel = String(row.contentChannel || "").toLowerCase();
  const subject = learningPathSubjectName(row);
  if (channel === "ott") {
    return { icon: Tv, label: subject ? `${subject} · OTT video` : "OTT video" };
  }
  if (row.fileUrl) {
    return { icon: PlayCircle, label: subject ? `${subject} · Video` : "Video · tap to play" };
  }
  const classNum = row.classNumber ? `Class ${row.classNumber}` : "";
  return {
    icon: Layers,
    label: [classNum, subject].filter(Boolean).join(" · ") || row.type || "Content",
  };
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
  icon?: "class" | "subject" | "chapter";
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
}: {
  code: string;
  label: string;
  classCount: number;
  itemCount: number;
  onSelect: () => void;
}) {
  const catalog = matchPlatformProduct(code, label);
  const Icon: LucideIcon = catalog?.icon ?? Layers;
  const gradient = catalog?.gradient ?? "linear-gradient(135deg, #0B1F3A 0%, #153456 100%)";

  return (
    <button type="button" className="streaming-mobile-product-card w-full" onClick={onSelect}>
      <span className="streaming-mobile-product-icon" style={{ background: gradient }}>
        <Icon className="h-6 w-6 text-white" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="streaming-card-title block">{label}</span>
        <span className="streaming-card-sub block">
          {classCount} class{classCount === 1 ? "" : "es"} · {itemCount} item
          {itemCount === 1 ? "" : "s"}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-[var(--streaming-muted)]" />
    </button>
  );
}

function ItemList({
  rows,
  onOpen,
}: {
  rows: LearningPathContentRow[];
  onOpen: (row: LearningPathContentRow) => void;
}) {
  const sortedRows = useMemo(() => sortByCatalogOrder(rows), [rows]);

  if (!sortedRows.length) {
    return <p className="streaming-empty">No content here yet.</p>;
  }
  return (
    <div className="space-y-2">
      {sortedRows.map((row, index) => {
        const meta = itemMeta(row);
        const Icon = meta.icon;
        const order =
          extractPeriodNumber(row.title) ??
          extractPeriodNumber(row.chapter) ??
          (typeof row.catalogOrder === "number" && row.catalogOrder > 0
            ? row.catalogOrder
            : extractLessonSequenceNumber(row.title) ??
              extractLessonSequenceNumber(row.chapter) ??
              index + 1);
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
              <span className="streaming-card-title block truncate">
                {row.title || "Untitled"}
              </span>
              <span className="streaming-card-sub block truncate">{meta.label}</span>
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
  loading = false,
  loadingLabel,
}: Props) {
  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string | null>(null);
  const [selectedChapterKey, setSelectedChapterKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const productGroups = useMemo(
    () =>
      groupLearningPathsByProduct(items, products, { keepEmpty: keepEmptyProducts }).map((group) => ({
        ...group,
        subCount: secondLevelGroups(group.items, drillDown).length,
      })),
    [items, products, drillDown, keepEmptyProducts],
  );

  useEffect(() => {
    const code = String(initialProductCode || "").trim();
    if (!code) return;
    const resolved = resolveProductGroupCatalogCode(code, productGroups) ?? code;
    setSelectedProductCode(resolved);
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
  }, [initialProductCode, productGroups]);

  const selectProduct = (code: string) => {
    if (onSelectProduct?.(code)) return;
    setSelectedProductCode(code);
    setQuery("");
  };

  const selectedProduct = useMemo(
    () =>
      selectedProductCode
        ? findProductGroupByCatalogCode(selectedProductCode, productGroups)
        : null,
    [productGroups, selectedProductCode],
  );

  const subGroups = useMemo(
    () => (selectedProduct ? secondLevelGroups(selectedProduct.items, drillDown) : []),
    [selectedProduct, drillDown],
  );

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

  const q = query.trim().toLowerCase();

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

  const subLabel = drillDown === "topic" ? "topic" : "class";
  const subLabelPlural = drillDown === "topic" ? "topics" : "classes";

  const goProducts = () => {
    setSelectedProductCode(null);
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
    setQuery("");
  };

  const goClasses = () => {
    setSelectedGroupKey(null);
    setSelectedSubjectKey(null);
    setSelectedChapterKey(null);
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

  if (awaitingInitialData) {
    return (
      <div className={shellClass}>
        <ProgramsBrowseLoading label={loadingLabel || `Loading ${productsPanelTitle.toLowerCase()}…`} />
      </div>
    );
  }

  // Class drill-down: chapter → items
  if (drillDown === "class" && selectedChapter && selectedSubject && selectedClass && selectedProduct) {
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
  if (drillDown === "class" && selectedSubject && selectedClass && selectedProduct && !selectedChapter) {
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

  // Class drill-down: class → subjects
  if (drillDown === "class" && selectedClass && selectedProduct) {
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

  // Topic drill-down: topic → items (legacy / super-admin)
  if (drillDown === "topic" && selectedTopicGroup && selectedProduct) {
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

  // Product → classes / topics
  if (selectedProduct) {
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
          <p className="streaming-empty">
            {q
              ? `No ${subLabelPlural} match your search.`
              : `No ${subLabelPlural} for this program yet.`}
          </p>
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
      {showSearch ? renderSearch("Search products…") : null}
      <div className="space-y-2">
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
              itemCount={group.items.length}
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
                  {group.subCount} {group.subCount === 1 ? subLabel : subLabelPlural} ·{" "}
                  {group.items.length} item{group.items.length === 1 ? "" : "s"}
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
