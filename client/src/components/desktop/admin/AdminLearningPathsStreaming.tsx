import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  isAbacusProductRef,
} from "@/lib/abacus-product";
import type { Product } from "@/lib/products";
import {
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathProducts,
  toBrowseProducts,
} from "@/lib/learning-paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import type { TeacherProductScope } from "@/lib/teacher-api";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";

const CACHE_KEY = "admin-my-programs";
const STALE_MS = 90_000;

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
  const [licensedScope, setLicensedScope] = useState<TeacherProductScope | null>(null);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);
  const lastLoadedAtRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const applyCatalog = useCallback(
    (catalog: Awaited<ReturnType<typeof loadStreamingLearningPathCatalog>>) => {
      if (!catalog) return;
      setProducts(toBrowseProducts(catalog.products, catalog.workspace));
      setRows(catalog.items);
      setLicensedScope(catalog.teacherScope);
      if (catalog.items.length) writeCache(catalog.items);
      lastLoadedAtRef.current = Date.now();
    },
    [],
  );

  const warmProductCount = warmProducts.length;
  const cachedRowCount = cachedRows?.length ?? 0;

  const load = useCallback(async () => {
    if (warmProductCount || cachedRowCount) {
      if (warmProductCount) {
        setProducts(toBrowseProducts(peekStreamingLearningPathProducts("admin")));
      }
      setLoading(false);
    } else {
      setLoading(true);
    }

    const catalog = await loadStreamingLearningPathCatalog("admin").catch(() => null);
    applyCatalog(catalog);
    setLoading(false);
  }, [applyCatalog, cachedRowCount, warmProductCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (refreshInFlightRef.current) return;
      if (Date.now() - lastLoadedAtRef.current < STALE_MS) return;
      refreshInFlightRef.current = true;
      void loadStreamingLearningPathCatalog("admin")
        .then((catalog) => applyCatalog(catalog))
        .finally(() => {
          refreshInFlightRef.current = false;
        });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [applyCatalog]);

  const browseProducts = useMemo(() => products, [products]);
  const viswamRows = useMemo(() => filterOutAbacusLearningPathRows(rows), [rows]);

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
        className="my-programs-desktop-browse min-h-[calc(100dvh-7.5rem)]"
        items={viswamRows}
        products={browseProducts}
        drillDown="topic"
        mobileLayout
        keepEmptyProducts={false}
        initialProductCode={initialProductCode}
        productsPanelTitle={MY_PROGRAMS_LABEL}
        productsPanelSubtitle="Choose a program, then pick a folder"
        loading={loading}
        loadingLabel={`Loading ${MY_PROGRAMS_LABEL.toLowerCase()}…`}
        onOpen={(row) => setPreview(row)}
        onSelectProduct={onSelectProduct}
        pathsAudience="admin"
        licensedScope={licensedScope}
        folderReferenceItems={rows}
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
