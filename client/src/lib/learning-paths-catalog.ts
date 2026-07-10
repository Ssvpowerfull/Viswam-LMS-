import { filterOutAbacusProducts } from "@/lib/abacus-product";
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

/** Licensed product tiles — same source as dashboard home rails (mobile parity). */
export function adminProductsFromWorkspace(
  workspace: ProductWorkspace | null | undefined,
): LicensedProductAssignment[] {
  const scope = buildSchoolAdminProductScope(workspace ?? null);
  return filterOutAbacusProducts(
    scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      sortOrder: p.sortOrder,
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    })) ?? [],
  );
}

function teacherProductsFromScope(
  scope: TeacherProductScope | null | undefined,
): LicensedProductAssignment[] {
  return filterOutAbacusProducts(
    scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      sortOrder: p.sortOrder,
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
    })) ?? [],
  );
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
): LicensedProductAssignment[] {
  if (audience === "teacher") {
    return filterOutAbacusProducts(teacherProductsFromScope(readWarmTeacherScope()));
  }
  const workspace = readWarmAdminWorkspace();
  return filterOutAbacusProducts(adminProductsFromWorkspace(workspace));
}

/** Fast licensed product list for My Programs tiles. */
export async function fetchStreamingLearningPathProducts(
  audience: PathsAudience,
  scope?: TeacherProductScope | null,
): Promise<LicensedProductAssignment[]> {
  if (audience === "admin") {
    const workspace = await fetchAdminProductWorkspace();
    return filterOutAbacusProducts(adminProductsFromWorkspace(workspace));
  }

  if (scope?.products?.length) {
    return filterOutAbacusProducts(teacherProductsFromScope(scope));
  }

  const dashboard = await fetchTeacherDashboard();
  return filterOutAbacusProducts(teacherProductsFromScope(dashboard?.productScope));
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
  opts?: { teacherScope?: TeacherProductScope | null },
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
    const products = filterOutAbacusProducts(adminProductsFromWorkspace(workspace));
    return {
      products,
      items: filterLearningPathsToLicensedProducts(pathRows, products),
      workspace,
      teacherScope: null,
    };
  }

  const [dashboard, pathRows] = await Promise.all([
    opts?.teacherScope?.products?.length
      ? Promise.resolve({ productScope: opts.teacherScope })
      : fetchTeacherDashboard(),
    fetchTeacherLearningPathRows(),
  ]);
  const teacherScope = (dashboard?.productScope as TeacherProductScope | null) ?? opts?.teacherScope ?? null;
  const products = filterOutAbacusProducts(teacherProductsFromScope(teacherScope));
  return {
    products,
    items: filterLearningPathsToLicensedProducts(pathRows, products),
    workspace: null,
    teacherScope,
  };
}
