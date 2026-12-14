import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  isAbacusProductRef,
  withLmsAbacusAssignedProducts,
} from "@/lib/abacus-product";
import type { Product } from "@/lib/products";
import {
  filterLearningPathsToLicensedProducts,
  toBrowseProducts,
  type LicensedProductAssignment,
} from "@/lib/learning-paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import {
  assignedProductsFromScope,
  buildStudentProductScope,
} from "@/lib/paths-browse-scope";
import {
  filterLearningPathsToLicensedScope,
} from "@/lib/licensed-class-scope";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram, studentProgramsTabUrl } from "@/lib/lms-abacus-navigation";
import { getUser } from "@/lib/auth-utils";
import { hasAbacusAccess } from "@/lib/product-access";
import { fetchDashboardBootstrap } from "@/lib/dashboard-bootstrap";
import { fetchStudentLearningPathRows } from "@/lib/student-learning-paths";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import type { TeacherProductScope } from "@/lib/teacher-api";

const CACHE_KEY = "student-my-programs-assignments-v1";

function productsFromBootstrap(
  products: LicensedProductAssignment[] | undefined,
  includeAbacus: boolean,
): LicensedProductAssignment[] {
  return withLmsAbacusAssignedProducts(products || [], includeAbacus);
}

export default function StudentLearningPathsStreaming() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const includeAbacus = hasAbacusAccess(getUser());
  const cachedRows = readUiCache<LearningPathContentRow[]>(CACHE_KEY);

  const [loading, setLoading] = useState(!cachedRows?.length);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [products, setProducts] = useState<Product[]>([]);
  const [licensedScope, setLicensedScope] = useState<TeacherProductScope | null>(null);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const load = useCallback(async () => {
    if (cachedRows?.length) setLoading(false);
    else setLoading(true);

    const bootstrapPromise = fetchDashboardBootstrap();
    const contentPromise = fetchStudentLearningPathRows();

    const bootstrap = await bootstrapPromise;
    const studentScope = buildStudentProductScope(bootstrap);
    setLicensedScope(studentScope);
    const licensed = productsFromBootstrap(
      assignedProductsFromScope(studentScope).map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
        sortOrder: p.sortOrder,
        posterUrl: p.posterUrl,
        updatedAt: p.updatedAt,
      })),
      includeAbacus,
    );
    const browseProducts = toBrowseProducts(licensed);
    if (browseProducts.length) {
      setProducts(browseProducts);
      setLoading(false);
    }

    const contentRows = await contentPromise;
    const productFiltered = filterLearningPathsToLicensedProducts(contentRows, licensed);
    const filteredRows = studentScope
      ? filterLearningPathsToLicensedScope(productFiltered, studentScope)
      : productFiltered;
    setRows(filteredRows);
    if (filteredRows.length) writeUiCache(CACHE_KEY, filteredRows);
    if (!browseProducts.length) setProducts(browseProducts);
    setLoading(false);
  }, [cachedRows?.length, includeAbacus]);

  useEffect(() => {
    void load();
  }, [load]);

  const browseProducts = useMemo(() => products, [products]);
  const viswamRows = useMemo(() => filterOutAbacusLearningPathRows(rows), [rows]);

  const onSelectProduct = useCallback(
    (productCode: string) => {
      if (!isAbacusProductRef(productCode)) return false;
      openLicensedProgram("student", productCode, setLocation);
      return true;
    },
    [setLocation],
  );

  const onProductCodeChange = useCallback(
    (productCode: string | null) => {
      const next = studentProgramsTabUrl(productCode || undefined);
      const cur = `${window.location.pathname}${window.location.search}`;
      if (cur === next) return;
      setLocation(next);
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
        onProductCodeChange={onProductCodeChange}
        pathsAudience="student"
        licensedScope={licensedScope}
        folderReferenceItems={rows}
      />

      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
        ottAudience="student"
      />
    </div>
  );
}
