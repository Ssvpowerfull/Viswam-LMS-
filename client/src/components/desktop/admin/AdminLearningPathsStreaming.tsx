import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { API_BASE_URL } from "@/lib/api-config";
import {
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
  normalizeProductCode,
  type Product,
} from "@/lib/products";
import { sortByCatalogOrder } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { useSearch } from "wouter";

const CACHE_KEY = "admin-my-programs";

function readCache(): LearningPathContentRow[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LearningPathContentRow[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(rows: LearningPathContentRow[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(rows));
  } catch {
    /* ignore */
  }
}

async function fetchAdminLearningPathRows(): Promise<LearningPathContentRow[]> {
  const token = localStorage.getItem("authToken");
  const res = await fetch(`${API_BASE_URL}/api/admin/learning-paths/content`, {
    headers: {
      Authorization: `Bearer ${token || ""}`,
      "Content-Type": "application/json",
    },
    cache: "default",
  });
  if (!res.ok) return [];
  const json = await res.json().catch(() => ({}));
  const rows = json.data || json || [];
  if (!Array.isArray(rows)) return [];
  return sortByCatalogOrder(rows as LearningPathContentRow[]);
}

export default function AdminLearningPathsStreaming() {
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const cachedRows = readCache();
  const [loading, setLoading] = useState(() => !cachedRows?.length);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [products, setProducts] = useState<Product[]>([]);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [workspace, pathRows] = await Promise.all([
        fetchAdminProductWorkspace(),
        fetchAdminLearningPathRows(),
      ]);
      if (cancelled) return;

      const scope = buildSchoolAdminProductScope(workspace);
      const byCode = new Map(
        (workspace?.products || []).map((p) => [normalizeProductCode(p.code), p]),
      );
      const licensed = new Set(
        (scope?.products || []).map((p) => normalizeProductCode(p.productCode)).filter(Boolean),
      );

      const licensedRows = pathRows.filter((row) => {
        const code = normalizeProductCode(row.productCode);
        return code && licensed.has(code);
      });

      const nextProducts: Product[] = (scope?.products || []).map((p) => {
        const prod = byCode.get(normalizeProductCode(p.productCode));
        return {
          code: p.productCode,
          name: prod?.name || p.productName,
          posterUrl: prod?.posterUrl || p.posterUrl,
          updatedAt: prod?.updatedAt || p.updatedAt,
        } as Product;
      });

      setProducts(nextProducts);
      setRows(licensedRows);
      writeCache(licensedRows);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const browseProducts = useMemo(
    () =>
      products.map((p) => ({
        code: p.code,
        name: p.name,
        posterUrl: p.posterUrl,
        updatedAt: p.updatedAt,
      })),
    [products],
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2 className="h-9 w-9 animate-spin" style={{ color: "var(--m-accent)" }} />
        <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading {MY_PROGRAMS_LABEL.toLowerCase()}…
        </p>
      </div>
    );
  }

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      <StreamingLearningPathsBrowse
        className="min-h-[calc(100dvh-7.5rem)]"
        items={rows}
        products={browseProducts}
        drillDown="class"
        mobileLayout
        keepEmptyProducts={browseProducts.length > 0}
        initialProductCode={initialProductCode}
        productsPanelTitle={MY_PROGRAMS_LABEL}
        productsPanelSubtitle="Choose a program, then pick a class"
        onOpen={(row) => setPreview(row)}
      />

      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
        ottAudience="admin"
      />
    </div>
  );
}
