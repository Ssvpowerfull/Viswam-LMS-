import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  filterOutAbacusProducts,
  isAbacusProductRef,
} from "@/lib/abacus-product";
import type { Product } from "@/lib/products";
import {
  fetchStreamingLearningPathProducts,
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathProducts,
  toBrowseProducts,
} from "@/lib/learning-paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";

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

export default function AdminLearningPathsStreaming() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const cachedRows = readCache();
  const warmProducts = peekStreamingLearningPathProducts("admin");
  const initialProducts = toBrowseProducts(warmProducts);
  const hasWarmData = Boolean(initialProducts.length || cachedRows?.length);

  const [loading, setLoading] = useState(!hasWarmData);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [workspace, setWorkspace] = useState<Awaited<
    ReturnType<typeof loadStreamingLearningPathCatalog>
  >["workspace"]>(null);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const load = useCallback(async () => {
    if (warmProducts.length) {
      setProducts(toBrowseProducts(warmProducts));
      setLoading(false);
    } else if (!cachedRows?.length) {
      setLoading(true);
    }

    const [fastProducts, catalog] = await Promise.all([
      fetchStreamingLearningPathProducts("admin").catch(() => []),
      loadStreamingLearningPathCatalog("admin").catch(() => null),
    ]);

    if (fastProducts.length) {
      setProducts(toBrowseProducts(fastProducts, catalog?.workspace));
    }

    if (catalog) {
      setWorkspace(catalog.workspace);
      setProducts(toBrowseProducts(catalog.products, catalog.workspace));
      setRows(catalog.items);
      if (catalog.items.length) writeCache(catalog.items);
    }

    setLoading(false);
  }, [cachedRows?.length, warmProducts.length]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refreshCatalog = () => {
      void loadStreamingLearningPathCatalog("admin").then((catalog) => {
        if (!catalog) return;
        setWorkspace(catalog.workspace);
        setProducts(toBrowseProducts(catalog.products, catalog.workspace));
        setRows(catalog.items);
        if (catalog.items.length) writeCache(catalog.items);
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshCatalog();
    };
    window.addEventListener("focus", refreshCatalog);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshCatalog);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const viswamRows = useMemo(() => filterOutAbacusLearningPathRows(rows), [rows]);
  const browseProducts = useMemo(
    () =>
      toBrowseProducts(
        filterOutAbacusProducts(
          products.map((p) => ({
            productCode: p.code,
            productName: p.name,
            sortOrder: p.sortOrder,
            posterUrl: p.posterUrl,
            updatedAt: p.updatedAt,
          })),
        ),
        workspace,
      ),
    [products, workspace],
  );

  const onSelectProduct = useCallback(
    (productCode: string) => {
      if (!isAbacusProductRef(productCode)) return false;
      openLicensedProgram("admin", productCode, setLocation);
      return true;
    },
    [setLocation],
  );

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      <StreamingLearningPathsBrowse
        className="min-h-[calc(100dvh-7.5rem)]"
        items={viswamRows}
        products={browseProducts}
        drillDown="class"
        mobileLayout
        keepEmptyProducts={browseProducts.length > 0}
        initialProductCode={initialProductCode}
        productsPanelTitle={MY_PROGRAMS_LABEL}
        productsPanelSubtitle="Choose a program, then pick a class"
        loading={loading}
        loadingLabel={`Loading ${MY_PROGRAMS_LABEL.toLowerCase()}…`}
        onSelectProduct={onSelectProduct}
        onOpen={(row) => setPreview(row)}
        pathsAudience="admin"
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
