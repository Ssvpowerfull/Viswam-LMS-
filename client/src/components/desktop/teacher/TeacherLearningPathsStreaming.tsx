import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  isAbacusProductRef,
  withLmsAbacusAssignedProducts,
} from "@/lib/abacus-product";
import type { Product } from "@/lib/products";
import {
  fetchStreamingLearningPathProducts,
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathProducts,
  toBrowseProducts,
} from "@/lib/learning-paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import type { TeacherProductScope } from "@/lib/teacher-api";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { getUser } from "@/lib/auth-utils";
import { hasAbacusAccess } from "@/lib/product-access";

const CACHE_KEY = "teacher-my-classes";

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
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const applyProducts = useCallback(
    (scope: TeacherProductScope | null) => {
      const next = warmTeacherProducts(scope, includeAbacus);
      if (next.length) setProducts(next);
    },
    [includeAbacus],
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
      }
    }

    const [fastProducts, catalog] = await Promise.all([
      fetchStreamingLearningPathProducts("teacher", productScopeProp, includeAbacus).catch(() => []),
      loadStreamingLearningPathCatalog("teacher", {
        teacherScope: productScopeProp,
        includeAbacus,
      }).catch(() => null),
    ]);

    if (fastProducts.length) {
      setProducts(toBrowseProducts(fastProducts));
    }

    if (catalog) {
      setProducts(toBrowseProducts(catalog.products));
      setRows(catalog.items);
      if (catalog.items.length) writeUiCache(CACHE_KEY, catalog.items);
      if (catalog.teacherScope) applyProducts(catalog.teacherScope);
    }

    setLoading(false);
  }, [applyProducts, cachedRows?.length, includeAbacus, productScopeProp]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (productScopeProp?.products?.length) {
      applyProducts(productScopeProp);
    }
  }, [applyProducts, productScopeProp]);

  useEffect(() => {
    const refreshCatalog = () => {
      void loadStreamingLearningPathCatalog("teacher", {
        teacherScope: productScopeProp,
        includeAbacus,
      }).then((catalog) => {
        if (!catalog) return;
        setProducts(toBrowseProducts(catalog.products));
        setRows(catalog.items);
        if (catalog.items.length) writeUiCache(CACHE_KEY, catalog.items);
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
  }, [includeAbacus, productScopeProp]);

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

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      <StreamingLearningPathsBrowse
        className="my-programs-desktop-browse min-h-[calc(100dvh-7.5rem)]"
        items={viswamRows}
        products={browseProducts}
        drillDown="topic"
        mobileLayout
        keepEmptyProducts={browseProducts.length > 0}
        initialProductCode={initialProductCode}
        productsPanelTitle={MY_PROGRAMS_LABEL}
        productsPanelSubtitle="Choose a program, then pick a folder"
        loading={loading}
        loadingLabel={`Loading ${MY_PROGRAMS_LABEL.toLowerCase()}…`}
        onOpen={(row) => setPreview(row)}
        onSelectProduct={onSelectProduct}
        pathsAudience="teacher"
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
