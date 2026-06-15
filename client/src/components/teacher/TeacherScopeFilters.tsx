import type { ReactNode } from "react";
import { BookMarked, BookOpen, Filter, Layers, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  normalizeTeacherProductCode,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import { classFilterValuesMatch, subjectNameMatchesFilter } from "@/lib/subject-names";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  productScope: TeacherProductScope | null;
  selectedProduct: string;
  selectedClass: string;
  selectedSubject: string;
  classOptions: string[];
  subjectOptions: string[];
  onProductChange: (code: string) => void;
  onClassChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  compact?: boolean;
};

function FilterChip({
  active,
  onClick,
  children,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all duration-200",
        active
          ? "border-transparent bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25 ring-2 ring-emerald-500/20"
          : "border-slate-200/90 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-900",
        className,
      )}
    >
      {children}
    </button>
  );
}

function FilterSection({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof BookMarked;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100/80 text-emerald-700">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {label}
        </span>
      </div>
      {children}
    </div>
  );
}

export function TeacherScopeFilters({
  productScope,
  selectedProduct,
  selectedClass,
  selectedSubject,
  classOptions,
  subjectOptions,
  onProductChange,
  onClassChange,
  onSubjectChange,
  compact = false,
}: Props) {
  const products = productScope?.products || [];

  const activeCount = [
    selectedProduct !== "all",
    selectedClass !== "all",
    selectedSubject !== "all",
  ].filter(Boolean).length;

  const selectedProductName =
    selectedProduct === "all"
      ? "All products"
      : products.find(
          (p) => normalizeTeacherProductCode(p.productCode) === normalizeTeacherProductCode(selectedProduct),
        )?.productName || selectedProduct;

  const useClassPills = classOptions.length > 0 && classOptions.length <= 8;
  const useSubjectPills = subjectOptions.length > 0 && subjectOptions.length <= 10;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white via-slate-50/30 to-emerald-50/40 shadow-sm",
        compact ? "p-4" : "p-5",
      )}
    >
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-emerald-200/20 blur-2xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-10 -left-6 h-28 w-28 rounded-full bg-teal-200/15 blur-2xl"
        aria-hidden
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
            <Filter className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Refine your view</p>
            <p className="text-xs text-slate-500">Product, class, then subject</p>
          </div>
        </div>
        {activeCount > 0 ? (
          <Badge className="gap-1 border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-50">
            <Sparkles className="h-3 w-3" />
            {activeCount} filter{activeCount === 1 ? "" : "s"} active
          </Badge>
        ) : (
          <Badge variant="secondary" className="font-normal text-slate-600">
            Showing everything assigned
          </Badge>
        )}
      </div>

      <div className={cn("relative grid gap-5 pt-4", compact ? "gap-4" : "sm:grid-cols-1")}>
        <FilterSection icon={BookMarked} label="Product">
          <div className="flex flex-wrap gap-2">
            <FilterChip active={selectedProduct === "all"} onClick={() => onProductChange("all")}>
              All products
            </FilterChip>
            {products.map((p) => {
              const active =
                normalizeTeacherProductCode(p.productCode) ===
                normalizeTeacherProductCode(selectedProduct);
              return (
                <FilterChip
                  key={p.productCode}
                  active={active}
                  onClick={() => onProductChange(p.productCode)}
                >
                  {p.productName}
                </FilterChip>
              );
            })}
          </div>
        </FilterSection>

        <div className="grid gap-5 sm:grid-cols-2">
          <FilterSection icon={Layers} label="Assigned class">
            {useClassPills ? (
              <div className="flex flex-wrap gap-2">
                <FilterChip active={selectedClass === "all"} onClick={() => onClassChange("all")}>
                  All classes
                </FilterChip>
                {classOptions.map((c) => (
                  <FilterChip
                    key={c}
                    active={selectedClass !== "all" && classFilterValuesMatch(selectedClass, c)}
                    onClick={() => onClassChange(c)}
                  >
                    Class {c}
                  </FilterChip>
                ))}
              </div>
            ) : (
              <Select value={selectedClass} onValueChange={onClassChange}>
                <SelectTrigger className="h-10 rounded-xl border-slate-200/90 bg-white/90 shadow-sm transition hover:border-emerald-300 focus:ring-emerald-500/20">
                  <div className="flex items-center gap-2 truncate">
                    <Layers className="h-4 w-4 shrink-0 text-emerald-600" />
                    <SelectValue placeholder="All classes" />
                  </div>
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all">All classes</SelectItem>
                  {classOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      Class {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FilterSection>

          <FilterSection icon={BookOpen} label="Assigned subject">
            {useSubjectPills ? (
              <div className="flex flex-wrap gap-2">
                <FilterChip
                  active={selectedSubject === "all"}
                  onClick={() => onSubjectChange("all")}
                >
                  All subjects
                </FilterChip>
                {subjectOptions.map((name) => (
                  <FilterChip
                    key={name}
                    active={selectedSubject !== "all" && subjectNameMatchesFilter(name, selectedSubject)}
                    onClick={() => onSubjectChange(name)}
                  >
                    {name}
                  </FilterChip>
                ))}
              </div>
            ) : (
              <Select value={selectedSubject} onValueChange={onSubjectChange}>
                <SelectTrigger className="h-10 rounded-xl border-slate-200/90 bg-white/90 shadow-sm transition hover:border-emerald-300 focus:ring-emerald-500/20">
                  <div className="flex items-center gap-2 truncate">
                    <BookOpen className="h-4 w-4 shrink-0 text-emerald-600" />
                    <SelectValue placeholder="All subjects" />
                  </div>
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all">All subjects</SelectItem>
                  {subjectOptions.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FilterSection>
        </div>
      </div>

      {activeCount > 0 ? (
        <p className="relative mt-4 border-t border-slate-200/60 pt-3 text-xs text-slate-500">
          Viewing{" "}
          <span className="font-medium text-slate-700">{selectedProductName}</span>
          {selectedClass !== "all" ? (
            <>
              {" "}
              · <span className="font-medium text-slate-700">Class {selectedClass}</span>
            </>
          ) : null}
          {selectedSubject !== "all" ? (
            <>
              {" "}
              · <span className="font-medium text-slate-700">{selectedSubject}</span>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
