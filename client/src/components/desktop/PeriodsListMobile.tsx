import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Clock } from "lucide-react";
import {
  VdPage,
  VdPageHeader,
  VdChipRow,
  VdListRow,
  VdLoading,
} from "@/components/desktop/ui/premium";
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

  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const rows =
          role === "admin"
            ? await fetchAdminPeriods(undefined, productCode === "all" ? undefined : productCode)
            : await fetchTeacherPeriods(productCode === "all" ? undefined : productCode);
        if (cancelled) return;
        setPeriods((rows as PeriodRow[]) || []);
      } catch (err) {
        if (cancelled) return;
        setPeriods([]);
        setLoadError(loadErrorMessage(err, "periods"));
      }
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [role, productCode, reloadKey]);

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
    <VdPage className="pt-4">
      <VdPageHeader
        title="Learning periods"
        subtitle="Tap a period to open assigned content"
        size="md"
      />

      {productChips.length ? (
        <VdChipRow items={productChips} selected={productCode} onSelect={setProductCode} />
      ) : null}
      {classChips.length ? (
        <VdChipRow items={classChips} selected={classFilter} onSelect={setClassFilter} />
      ) : null}

      {loading ? (
        <VdLoading />
      ) : loadError ? (
        <LoadError className="m-4" message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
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
              <VdListRow
                key={p.id}
                title={p.label}
                subtitle={`${p.contents?.length ?? 0} items · ${p.completedCount ?? 0} done${subjects.length ? ` · ${subjects.join(" · ")}` : ""}`}
                icon={Clock}
                onClick={() => setLocation(`/${role}/period/${p.id}`)}
              />
            );
          })}
        </div>
      )}
    </VdPage>
  );
}
