import { Filter } from "lucide-react";
import { VdBadge, VdChipRow, VdFilterDropdown, VdSurface } from "@/components/desktop/ui/premium";

export type DownloadsSortKey =
  | "newest"
  | "oldest"
  | "title-asc"
  | "title-desc"
  | "size-desc"
  | "size-asc";

const SORT_ITEMS: { id: DownloadsSortKey; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "title-asc", label: "A → Z" },
  { id: "title-desc", label: "Z → A" },
  { id: "size-desc", label: "Largest" },
  { id: "size-asc", label: "Smallest" },
];

type Props = {
  productOptions: string[];
  classOptions: string[];
  subjectOptions: string[];
  selectedProduct: string;
  selectedClass: string;
  selectedSubject: string;
  sortBy: DownloadsSortKey;
  onProductChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onSortChange: (value: DownloadsSortKey) => void;
};

export function DesktopDownloadsRefineCard({
  productOptions,
  classOptions,
  subjectOptions,
  selectedProduct,
  selectedClass,
  selectedSubject,
  sortBy,
  onProductChange,
  onClassChange,
  onSubjectChange,
  onSortChange,
}: Props) {
  const activeCount = [
    selectedProduct !== "all",
    selectedClass !== "all",
    selectedSubject !== "all",
  ].filter(Boolean).length;

  return (
    <VdSurface variant="glass" className="vd-downloads-refine">
      <div className="vd-downloads-refine__header">
        <div className="flex items-center gap-3">
          <span className="vd-downloads-refine__icon">
            <Filter className="h-4 w-4" />
          </span>
          <div>
            <p className="font-bold" style={{ color: "var(--m-text)" }}>
              Refine your view
            </p>
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              Product · class · subject · sort
            </p>
          </div>
        </div>
        <VdBadge variant={activeCount > 0 ? "accent" : "muted"}>
          {activeCount > 0 ? `${activeCount} active` : "All"}
        </VdBadge>
      </div>

      <div className="vd-downloads-refine__filters">
        {productOptions.length > 0 ? (
          <VdFilterDropdown
            label="Product"
            value={selectedProduct}
            options={[
              { value: "all", label: "All products" },
              ...productOptions.map((code) => ({ value: code, label: code })),
            ]}
            onChange={onProductChange}
          />
        ) : null}
        {classOptions.length > 0 ? (
          <VdFilterDropdown
            label="Class"
            value={selectedClass}
            options={[
              { value: "all", label: "All classes" },
              ...classOptions.map((c) => ({ value: c, label: `Class ${c}` })),
            ]}
            onChange={onClassChange}
          />
        ) : null}
        {subjectOptions.length > 0 ? (
          <VdFilterDropdown
            label="Subject"
            value={selectedSubject}
            options={[
              { value: "all", label: "All subjects" },
              ...subjectOptions.map((name) => ({ value: name, label: name })),
            ]}
            onChange={onSubjectChange}
          />
        ) : null}
      </div>

      <div className="vd-downloads-refine__sort">
        <p className="vd-field-label !mb-2">Sort by</p>
        <VdChipRow
          items={SORT_ITEMS}
          selected={sortBy}
          onSelect={(id) => onSortChange(id as DownloadsSortKey)}
        />
      </div>
    </VdSurface>
  );
}
