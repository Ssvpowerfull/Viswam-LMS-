import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Clock, ChevronRight } from "lucide-react";
import { SaChipRow } from "@/components/desktop/superadmin/ui";
import { fetchAdminPeriods } from "@/lib/periods";
import { fetchTeacherPeriods } from "@/lib/teacher-api";

type PeriodRow = {
  id: string;
  label: string;
  productCode?: string;
  sortOrder?: number;
  completedCount?: number;
  contents?: Array<{ classNumber?: string; subjectName?: string }>;
};

function plainSubject(name?: string): string {
  return String(name || "").replace(/\s*\([^)]*\)\s*/g, "").trim();
}

export default function PeriodsListMobile({
  role,
  products,
}: {
  role: "admin" | "teacher";
  products?: { code: string; name: string }[];
}) {
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [productCode, setProductCode] = useState("all");
  const [classFilter, setClassFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const rows =
        role === "admin"
          ? await fetchAdminPeriods(undefined, productCode === "all" ? undefined : productCode)
          : await fetchTeacherPeriods(productCode === "all" ? undefined : productCode);
      if (cancelled) return;
      setPeriods((rows as PeriodRow[]) || []);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [role, productCode]);

  useEffect(() => {
    setClassFilter("all");
  }, [productCode]);

  const productChips = useMemo(() => {
    const list = products && products.length ? products : [];
    if (!list.length) {
      const codes = new Set<string>();
      periods.forEach((p) => p.productCode && codes.add(p.productCode));
      const derived = Array.from(codes).sort();
      if (derived.length <= 1) return [];
      return [
        { id: "all", label: "All products" },
        ...derived.map((c) => ({ id: c, label: c })),
      ];
    }
    if (list.length <= 1) return [];
    return [
      { id: "all", label: "All products" },
      ...list.map((p) => ({ id: p.code, label: p.name })),
    ];
  }, [products, periods]);

  const classChips = useMemo(() => {
    const set = new Set<string>();
    periods.forEach((p) =>
      (p.contents || []).forEach((c) => {
        const cn = String(c.classNumber || "").trim();
        if (cn) set.add(cn);
      }),
    );
    const sorted = Array.from(set).sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    if (sorted.length <= 1) return [];
    return [{ id: "all", label: "All classes" }, ...sorted.map((c) => ({ id: c, label: `Class ${c}` }))];
  }, [periods]);

  const filtered = useMemo(() => {
    const sorted = [...periods].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    if (classFilter === "all") return sorted;
    return sorted.filter((p) =>
      (p.contents || []).some((c) => String(c.classNumber || "").trim() === classFilter),
    );
  }, [periods, classFilter]);

  return (
    <div className="vd-content px-4 pb-24 pt-4 sm:px-6">
      <h1 className="text-[22px] font-extrabold" style={{ color: "var(--m-text)" }}>
        Learning periods
      </h1>
      <p className="mb-3 text-[13px]" style={{ color: "var(--m-text-muted)" }}>
        Tap a period to open assigned content
      </p>

      {productChips.length ? (
        <SaChipRow items={productChips} selected={productCode} onSelect={setProductCode} />
      ) : null}
      {classChips.length ? (
        <SaChipRow items={classChips} selected={classFilter} onSelect={setClassFilter} />
      ) : null}

      {loading ? (
        <div className="flex justify-center py-24">
          <div
            className="h-8 w-8 animate-spin rounded-full border-2"
            style={{ borderColor: "var(--m-border)", borderTopColor: "var(--m-accent)" }}
          />
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          {periods.length
            ? "No periods match your filters. Try a different class."
            : "No periods for this product yet. Super admin creates periods in the platform."}
        </p>
      ) : (
        <div className="mt-1 space-y-2.5">
          {filtered.map((p) => {
            const subjects = Array.from(
              new Set((p.contents || []).map((c) => plainSubject(c.subjectName)).filter(Boolean)),
            ).slice(0, 3);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setLocation(`/${role}/period/${p.id}`)}
                className="flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-transform hover:-translate-y-0.5"
                style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
              >
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
                >
                  <Clock className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold" style={{ color: "var(--m-text)" }}>
                    {p.label}
                  </span>
                  <span className="block truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {(p.contents?.length ?? 0)} items · {p.completedCount ?? 0} done
                    {subjects.length ? ` · ${subjects.join(" · ")}` : ""}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0" style={{ color: "var(--m-text-muted)" }} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
