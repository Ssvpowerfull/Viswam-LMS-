import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  isAbacusProductRef,
  withLmsAbacusAssignedProducts,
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
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL, teacherProgramsTabUrl } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { getUser } from "@/lib/auth-utils";
import { hasAbacusAccess } from "@/lib/product-access";

const CACHE_KEY = "teacher-my-classes";
const STALE_MS = 90_000;

function scopeToLicensedProducts(scope: TeacherProductScope | null, includeAbacus: boolean) {
  return withLmsAbacusAssignedProducts(
    (scope?.products || []).map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      sortOrder: p.sortOrder,
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    })),
    includeAbacus,
  );
}

function warmTeacherProducts(scope: TeacherProductScope | null, includeAbacus: boolean): Product[] {
  if (scope?.products?.length) {
    return toBrowseProducts(scopeToLicensedProducts(scope, includeAbacus));
  }
  return toBrowseProducts(peekStreamingLearningPathProducts("teacher", includeAbacus));
}

export default function TeacherLearningPathsStreaming({
  productScope: productScopeProp,
}: {
  productScope: TeacherProductScope | null;
}) {
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const includeAbacus = hasAbacusAccess(getUser());

  const cachedRows = readUiCache<LearningPathContentRow[]>(CACHE_KEY);
  const initialProducts = warmTeacherProducts(productScopeProp, includeAbacus);
  const hasWarmData = Boolean(initialProducts.length || cachedRows?.length);

  const [loading, setLoading] = useState(!hasWarmData);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [licensedScope, setLicensedScope] = useState<TeacherProductScope | null>(productScopeProp);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);
  const lastLoadedAtRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const applyProducts = useCallback(
    (scope: TeacherProductScope | null) => {
      const next = warmTeacherProducts(scope, includeAbacus);
      if (next.length) setProducts(next);
    },
    [includeAbacus],
  );

  const applyCatalog = useCallback(
    (catalog: Awaited<ReturnType<typeof loadStreamingLearningPathCatalog>>) => {
      if (!catalog) return;
      setProducts(toBrowseProducts(catalog.products));
      setRows(catalog.items);
      if (catalog.items.length) writeUiCache(CACHE_KEY, catalog.items);
      if (catalog.teacherScope) {
        applyProducts(catalog.teacherScope);
        setLicensedScope(catalog.teacherScope);
      }
      lastLoadedAtRef.current = Date.now();
    },
    [applyProducts],
  );

  const load = useCallback(async () => {
    if (productScopeProp?.products?.length) {
      applyProducts(productScopeProp);
      setLoading(false);
    } else {
      const warm = peekStreamingLearningPathProducts("teacher", includeAbacus);
      if (warm.length) {
        setProducts(toBrowseProducts(warm));
        setLoading(false);
      } else if (!cachedRows?.length) {
        setLoading(true);
      } else {
        setLoading(false);
      }
    }

    const catalog = await loadStreamingLearningPathCatalog("teacher", {
      teacherScope: productScopeProp,
      includeAbacus,
    }).catch(() => null);

    if (catalog) applyCatalog(catalog);
    setLoading(false);
  }, [applyCatalog, applyProducts, cachedRows?.length, includeAbacus, productScopeProp]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (productScopeProp?.products?.length) {
      applyProducts(productScopeProp);
      setLicensedScope(productScopeProp);
      setLoading(false);
    }
  }, [applyProducts, productScopeProp]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (refreshInFlightRef.current) return;
      if (Date.now() - lastLoadedAtRef.current < STALE_MS) return;
      refreshInFlightRef.current = true;
      void loadStreamingLearningPathCatalog("teacher", {
        teacherScope: productScopeProp,
        includeAbacus,
      })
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
  }, [applyCatalog, includeAbacus, productScopeProp]);

  const browseProducts = useMemo(() => products, [products]);
  const viswamRows = useMemo(() => filterOutAbacusLearningPathRows(rows), [rows]);
  const [, setLocation] = useLocation();

  const onSelectProduct = useCallback(
    (productCode: string) => {
      if (!isAbacusProductRef(productCode)) return false;
      openLicensedProgram("teacher", productCode, setLocation);
      return true;
    },
    [setLocation],
  );

  const onProductCodeChange = useCallback(
    (productCode: string | null) => {
      const next = teacherProgramsTabUrl(productCode || undefined);
      const cur = `${window.location.pathname}${window.location.search}`;
      if (cur === next) return;
      setLocation(next);
    },
    [setLocation],
  );

  return (
    <div className="teacher-programs-screen vd-content flex h-[calc(100dvh-4.75rem)] min-h-0 flex-col overflow-hidden px-4 pt-3 sm:px-6">
      <StreamingLearningPathsBrowse
        className="my-programs-desktop-browse h-full min-h-0 flex-1"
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
        onProductCodeChange={onProductCodeChange}
        pathsAudience="teacher"
        licensedScope={licensedScope}
        folderReferenceItems={rows}
      />

      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
