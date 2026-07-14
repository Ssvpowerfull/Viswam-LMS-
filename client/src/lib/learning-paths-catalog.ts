import { withLmsAbacusAssignedProducts, schoolHasAbacusProduct } from "@/lib/abacus-product";
import { sortLearningPathContentRows } from "@/lib/catalog-order";
import { readUiCache } from "@/lib/desktop/ui-cache";
import {
  resolvePathRowProductCode,
  type LearningPathContentRow,
} from "@/lib/learning-path-groups";
import {
  ADMIN_HOME_UI_CACHE_KEY,
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
  getCachedAdminProductWorkspace,
  normalizeProductCode,
  sortLicensedProductsByCatalogOrder,
  type Product,
  type ProductWorkspace,
} from "@/lib/products";
import {
  fetchAdminLearningPathRows,
  fetchTeacherDashboard,
  fetchTeacherLearningPathRows,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import { dedupeLicensedProductsByCatalog, matchPlatformProductCatalog, productCodesMatchCatalog } from "@/lib/product-catalog-match";
import { filterLearningPathsToLicensedScope } from "@/lib/licensed-class-scope";

export type PathsAudience = "admin" | "teacher";

export type LicensedProductAssignment = {
  productCode: string;
  productName: string;
  sortOrder?: number;
  posterUrl?: string;
  updatedAt?: string;
};

type TeacherHomeCache = {
  scope?: TeacherProductScope | null;
  stats?: Record<string, number>;
};

type AdminHomeCache = {
  workspace?: ProductWorkspace | null;
};

function licensedForMyPrograms(
  products: LicensedProductAssignment[],
  includeAbacus?: boolean,
): LicensedProductAssignment[] {
  const include =
    includeAbacus ??
    schoolHasAbacusProduct(products.map((p) => p.productCode));
  return withLmsAbacusAssignedProducts(products, include);
}

/** Licensed product tiles — same source as dashboard home rails (mobile parity). */
export function adminProductsFromWorkspace(
  workspace: ProductWorkspace | null | undefined,
  includeAbacus?: boolean,
): LicensedProductAssignment[] {
  const scope = buildSchoolAdminProductScope(workspace ?? null);
  const raw =
    scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      sortOrder: p.sortOrder,
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    })) ?? [];
  return licensedForMyPrograms(raw, includeAbacus);
}

function teacherProductsFromScope(
  scope: TeacherProductScope | null | undefined,
  includeAbacus?: boolean,
): LicensedProductAssignment[] {
  const raw =
    scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      sortOrder: p.sortOrder,
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    })) ?? [];
  return licensedForMyPrograms(raw, includeAbacus);
}

function readWarmTeacherScope(): TeacherProductScope | null {
  const cached = readUiCache<TeacherHomeCache>("teacher-home");
  return cached?.scope ?? null;
}

function readWarmAdminWorkspace(): ProductWorkspace | null {
  const mem = getCachedAdminProductWorkspace();
  if (mem) return mem;
  const cached = readUiCache<AdminHomeCache>(ADMIN_HOME_UI_CACHE_KEY);
  return cached?.workspace ?? null;
}

export function peekStreamingLearningPathProducts(
  audience: PathsAudience,
  includeAbacus?: boolean,
): LicensedProductAssignment[] {
  if (audience === "teacher") {
    return teacherProductsFromScope(readWarmTeacherScope(), includeAbacus);
  }
  const workspace = readWarmAdminWorkspace();
  return adminProductsFromWorkspace(workspace, includeAbacus);
}

/** Fast licensed product list for My Programs tiles. */
export async function fetchStreamingLearningPathProducts(
  audience: PathsAudience,
  scope?: TeacherProductScope | null,
  includeAbacus?: boolean,
): Promise<LicensedProductAssignment[]> {
  if (audience === "admin") {
    const workspace = await fetchAdminProductWorkspace();
    return adminProductsFromWorkspace(workspace, includeAbacus);
  }

  if (scope?.products?.length) {
    return teacherProductsFromScope(scope, includeAbacus);
  }

  const dashboard = await fetchTeacherDashboard();
  return teacherProductsFromScope(dashboard?.productScope, includeAbacus);
}

export function filterLearningPathsToLicensedProducts(
  items: LearningPathContentRow[],
  products: LicensedProductAssignment[],
): LearningPathContentRow[] {
  const licensed = dedupeLicensedProductsByCatalog(
    products.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
    })),
  );
  if (!licensed.length) return [];
  return sortLearningPathContentRows(
    items.filter((row) => {
      const rowCode = normalizeProductCode(resolvePathRowProductCode(row));
      if (!rowCode) return true;
      const subjectName =
        typeof row.subject === "object" ? row.subject?.name : undefined;
      return licensed.some((p) =>
        productCodesMatchCatalog(p.productCode, rowCode, subjectName),
      );
    }),
  );
}

export function toBrowseProducts(
  products: LicensedProductAssignment[],
  workspace?: ProductWorkspace | null,
): Product[] {
  const byCode = new Map(
    (workspace?.products || []).map((p) => [normalizeProductCode(p.code), p]),
  );
  return sortLicensedProductsByCatalogOrder(
    dedupeLicensedProductsByCatalog(products).map((p) => {
      const meta = byCode.get(normalizeProductCode(p.productCode));
      return {
        code: p.productCode,
        name: meta?.name || p.productName,
        posterUrl: meta?.posterUrl || p.posterUrl,
        updatedAt: meta?.updatedAt || p.updatedAt,
        sortOrder: meta?.sortOrder ?? p.sortOrder,
      } as Product;
    }),
    workspace?.products,
  );
}

export async function loadStreamingLearningPathCatalog(
  audience: PathsAudience,
  opts?: { teacherScope?: TeacherProductScope | null; includeAbacus?: boolean },
): Promise<{
  products: LicensedProductAssignment[];
  items: LearningPathContentRow[];
  workspace: ProductWorkspace | null;
  teacherScope: TeacherProductScope | null;
}> {
  const scopeKey = opts?.teacherScope?.products?.map((p) => p.productCode).join(",") || "";
  const cacheKey = `${audience}:${opts?.includeAbacus ? "1" : "0"}:${scopeKey}`;
  return coalesceCatalogLoad(cacheKey, () => loadStreamingLearningPathCatalogUncached(audience, opts));
}

const catalogInflight = new Map<string, Promise<{
  products: LicensedProductAssignment[];
  items: LearningPathContentRow[];
  workspace: ProductWorkspace | null;
  teacherScope: TeacherProductScope | null;
}>>();

function coalesceCatalogLoad<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = catalogInflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = run().finally(() => {
    if (catalogInflight.get(key) === promise) catalogInflight.delete(key);
  });
  catalogInflight.set(key, promise as Promise<{
    products: LicensedProductAssignment[];
    items: LearningPathContentRow[];
    workspace: ProductWorkspace | null;
    teacherScope: TeacherProductScope | null;
  }>);
  return promise;
}

async function loadStreamingLearningPathCatalogUncached(
  audience: PathsAudience,
  opts?: { teacherScope?: TeacherProductScope | null; includeAbacus?: boolean },
): Promise<{
  products: LicensedProductAssignment[];
  items: LearningPathContentRow[];
  workspace: ProductWorkspace | null;
  teacherScope: TeacherProductScope | null;
}> {
  if (audience === "admin") {
    const [workspace, pathRows] = await Promise.all([
      fetchAdminProductWorkspace(),
      fetchAdminLearningPathRows(),
    ]);
    const products = adminProductsFromWorkspace(workspace, opts?.includeAbacus);
    const adminScope = buildSchoolAdminProductScope(workspace ?? null);
    const licensedItems = adminScope
      ? filterLearningPathsToLicensedScope(
          filterLearningPathsToLicensedProducts(pathRows, products),
          adminScope,
        )
      : filterLearningPathsToLicensedProducts(pathRows, products);
    return {
      products,
      items: licensedItems,
      workspace,
      teacherScope: adminScope,
    };
  }

  const hasWarmTeacherScope = Boolean(opts?.teacherScope?.products?.length);

  const [dashboard, pathRows] = await Promise.all([
    hasWarmTeacherScope
      ? Promise.resolve({ productScope: opts!.teacherScope })
      : fetchTeacherDashboard(),
    fetchTeacherLearningPathRows(),
  ]);
  const teacherScope =
    (dashboard?.productScope as TeacherProductScope | null) ??
    opts?.teacherScope ??
    null;
  const products = teacherProductsFromScope(teacherScope, opts?.includeAbacus);
  const licensedItems = teacherScope
    ? filterLearningPathsToLicensedScope(
        filterLearningPathsToLicensedProducts(pathRows, products),
        teacherScope,
      )
    : filterLearningPathsToLicensedProducts(pathRows, products);
  return {
    products,
    items: licensedItems,
    workspace: null,
    teacherScope,
  };
}
