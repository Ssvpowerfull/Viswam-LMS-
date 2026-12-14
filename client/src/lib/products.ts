import { API_BASE_URL } from "@/lib/api-config";
import { HttpError, loadFailed } from "@/lib/http-error";
import { schoolAdminApiUrl } from "@/lib/school-admin-api";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { dedupeLicensedProductsByCatalog, matchPlatformProductCatalog } from "@/lib/product-catalog-match";
import type { TeacherProductScope, TeacherProductSlot } from "@/lib/teacher-api";
import {
  resolveAbacusOttSubjectId,
  ABACUS_OTT_CURRICULUM_CLASS,
} from "@/lib/super-admin/abacus-ott-slots";

export type ProductStructureType = "class_based" | "level_based";

export type SubjectsByClass = Record<string, string[]>;

export type Product = {
  _id?: string;
  code: string;
  name: string;
  description?: string;
  /** Superadmin family group e.g. Risers, Winners, Prime, Abacus */
  productGroup?: string;
  /** Visible on Admin/Teacher/Student dashboards without school assignment. */
  openAccess?: boolean;
  posterUrl?: string;
  isPremium?: boolean;
  allowedContentTypes?: string[];
  structureType?: ProductStructureType;
  catalogClassNumbers?: string[];
  sameSubjectsForAllClasses?: boolean;
  catalogSubjects?: string[];
  subjectsByClass?: SubjectsByClass;
  catalogCategories?: string[];
  isActive?: boolean;
  sortOrder?: number;
  periodUseSubtopics?: boolean;
  updatedAt?: string;
};

/** Cache-bust token for dashboard poster images after super-admin updates. */
export function productPosterCacheKey(
  prod?: { posterUrl?: string | null; updatedAt?: string | null } | null,
): string | undefined {
  const url = String(prod?.posterUrl || "").trim();
  if (!url) return undefined;
  const at = prod?.updatedAt ? String(prod.updatedAt) : "";
  return at ? `${url}|${at}` : url;
}

export function normalizeClassNumber(value: string) {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return String(value).trim();
  // "01" and "1" must match the same licensed class slot.
  return String(parseInt(digits, 10));
}

function sortNumericStrings(nums: string[]) {
  return [...new Set(nums)].sort((a, b) => Number(a) - Number(b));
}

export function getProductLevelNumbers(product?: Product | null): string[] {
  if (!product || !isLevelBasedProduct(product)) return [];
  const nums = (product.catalogClassNumbers || [])
    .map(normalizeClassNumber)
    .filter(Boolean);
  return sortNumericStrings(nums);
}

export function getProductClassNumbers(product?: Product | null): string[] {
  if (!product) return [];
  const nums = (product.catalogClassNumbers || [])
    .map(normalizeClassNumber)
    .filter(Boolean);
  if (nums.length) return sortNumericStrings(nums);
  if (product.sameSubjectsForAllClasses === false && product.subjectsByClass) {
    return Object.keys(product.subjectsByClass)
      .map(normalizeClassNumber)
      .filter(Boolean)
      .sort((a, b) => Number(a) - Number(b));
  }
  if (isLevelBasedProduct(product)) {
    const n = Math.max(1, (product.catalogCategories || []).length);
    return sortNumericStrings(
      Array.from({ length: Math.min(n, 12) }, (_, i) => String(i + 1)),
    );
  }
  const hay = `${product.code || ""} ${product.name || ""}`;
  if (/ABACUS/i.test(hay)) return ["1", "2", "3"];
  return [];
}

export function getSubjectsForClass(product?: Product | null, classNumber?: string): string[] {
  if (!product) return [];
  if (isLevelBasedProduct(product)) return product.catalogCategories || [];
  const cn = normalizeClassNumber(classNumber || "");
  if (product.sameSubjectsForAllClasses === false && cn && product.subjectsByClass?.[cn]?.length) {
    return product.subjectsByClass[cn];
  }
  return product.catalogSubjects || [];
}

export function isLevelBasedProduct(product?: Product | null) {
  return product?.structureType === "level_based";
}

export function productStructureSlotLabel(
  product: Product | null | undefined,
  classNumber: string | number | undefined,
): string {
  const n = String(classNumber ?? "").trim();
  if (!n) return "—";
  return isLevelBasedProduct(product) ? `Level ${n}` : `Class ${n}`;
}

export function getProductCatalogTags(product?: Product | null) {
  if (isLevelBasedProduct(product)) {
    return product?.catalogCategories || [];
  }
  if (product?.sameSubjectsForAllClasses === false && product.subjectsByClass) {
    const union = new Set<string>();
    Object.values(product.subjectsByClass).forEach((list) =>
      list.forEach((s) => union.add(s)),
    );
    if (union.size) return [...union];
  }
  return product?.catalogSubjects || [];
}

export const SUBJECT_PRESETS = [
  "Mathematics",
  "Science",
  "English",
  "Hindi",
  "Social Studies",
  "Abacus",
  "Physics",
  "Chemistry",
  "Biology",
];

export const CATEGORY_PRESETS = [
  "Beginner",
  "Intermediate",
  "Advanced",
  "Level 1",
  "Level 2",
  "Level 3",
  "Foundation",
  "Mastery",
];

export type CatalogClass = {
  _id: string;
  classNumber: string;
  label: string;
  description?: string;
};

export type ProductCurriculum = {
  product: Product;
  classes: CatalogClass[];
  subjects: {
    _id: string;
    name: string;
    classNumber?: string;
    productCode?: string;
    board?: string;
  }[];
};

export async function fetchProductCurriculum(
  productCode: string,
): Promise<ProductCurriculum | null> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(productCode)}/curriculum`,
    { headers: authHeaders() },
  );
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchAdminProductCurriculum(
  productCode: string,
): Promise<ProductCurriculum | null> {
  const res = await fetch(
    `${API_BASE_URL}/api/admin/products/${encodeURIComponent(productCode)}/curriculum`,
    { headers: authHeaders() },
  );
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function provisionProductCurriculum(
  productCode: string,
  opts?: { classNumbers?: string[]; classesFrom?: string; classesTo?: string },
): Promise<{ ok: boolean; data?: Record<string, unknown>; message?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(productCode)}/provision-curriculum`,
    {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(opts || {}),
    },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Setup failed" };
  return { ok: true, data: json.data, message: json.message };
}

export async function ensureAbacusOttSubjectId(
  productCode: string,
  level: string,
  classNumber: string = "1",
  category = "",
): Promise<{ ok: boolean; subjectId?: string; message?: string }> {
  const qs = new URLSearchParams({ level, classNumber });
  if (category.trim()) qs.set("abacusCategory", category.trim());
  let apiMessage = "";
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(productCode)}/abacus-ott-subject?${qs.toString()}`,
      { headers: authHeaders() },
    );
    const json = await res.json().catch(() => ({}));
    apiMessage = String(json?.message || "").trim();
    const subjectId = json?.data?.subjectId as string | undefined;
    if (res.ok && subjectId) {
      return { ok: true, subjectId, message: json.message };
    }
  } catch {
    /* try POST below */
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(productCode)}/abacus-ott-subject`,
      {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          level,
          classNumber,
          ...(category.trim() ? { abacusCategory: category.trim() } : {}),
        }),
      },
    );
    const json = await res.json().catch(() => ({}));
    apiMessage = String(json?.message || apiMessage || "").trim();
    const subjectId = json?.data?.subjectId as string | undefined;
    if (res.ok && subjectId) {
      return { ok: true, subjectId, message: json.message };
    }
  } catch {
    /* fall through */
  }

  const curriculum = await fetchProductCurriculum(productCode);
  const subjectId = curriculum
    ? resolveAbacusOttSubjectId(
        curriculum.subjects,
        level,
        classNumber || ABACUS_OTT_CURRICULUM_CLASS,
        category,
      )
    : "";
  if (subjectId) return { ok: true, subjectId };

  return {
    ok: false,
    message:
      apiMessage ||
      `Could not link Abacus level ${level}. Restart the backend, then try Save again.`,
  };
}

/** @deprecated */
export const importSubjectsFromProduct = provisionProductCurriculum;

export type ClassLicenseRow = {
  classId: string;
  classLabel?: string;
  maxStrength: number;
  currentCount?: number;
  remaining?: number;
  isLocked?: boolean;
  isFull?: boolean;
};

export type ProductScope = {
  productCode: string;
  classLicenses: ClassLicenseRow[];
};

export type SchoolProductAssignment = {
  productCode: string;
  classesFrom: string;
  classesTo: string;
  /** Max students allowed in each class in the range (not pooled across the range). */
  maxStrength: number;
  maxStrengthPerClass?: number;
  classSlotsInRange?: number;
  totalMaxStrength?: number;
  currentCount?: number;
  remaining?: number;
  isFull?: boolean;
  classLicenses?: { classNumber: string; maxStrength: number; subjects?: string[] }[];
  /** Denormalized from Product — set by workspace API for dashboard posters. */
  posterUrl?: string;
  productUpdatedAt?: string;
};

/** Whether a class/level number is licensed under a product assignment row. */
export function classLicensedInAssignment(
  assignment: Pick<SchoolProductAssignment, "productCode" | "classesFrom" | "classesTo" | "classLicenses">,
  classNumber: string,
): boolean {
  if (!assignment?.productCode) return false;
  const cn = normalizeClassNumber(classNumber);
  if (assignment.classLicenses?.length) {
    return assignment.classLicenses.some(
      (l) => normalizeClassNumber(l.classNumber) === cn,
    );
  }
  const fromRaw = String(assignment.classesFrom ?? "").trim();
  const toRaw = String(assignment.classesTo ?? "").trim();
  // Product code licensed without a class range (legacy productCodes-only rows).
  if (!fromRaw && !toRaw) return Boolean(cn);
  const n = parseInt(cn, 10);
  const from = parseInt(fromRaw, 10);
  const to = parseInt(toRaw, 10);
  if (!Number.isFinite(n) || !Number.isFinite(from) || !Number.isFinite(to)) return false;
  return n >= Math.min(from, to) && n <= Math.max(from, to);
}

/** First licensed product for a grade (legacy single-product lookups). */
export function resolveProductCodeForClassNumber(
  classNumber: string,
  assignments: SchoolProductAssignment[],
): string {
  const match = assignments.find((a) => classLicensedInAssignment(a, classNumber));
  return match?.productCode || "";
}

/** All licensed products for a grade (schools may license multiple products per class). */
export function resolveProductCodesForClassNumber(
  classNumber: string,
  assignments: SchoolProductAssignment[],
): string[] {
  return [
    ...new Set(
      assignments
        .filter((a) => classLicensedInAssignment(a, classNumber))
        .map((a) => a.productCode)
        .filter(Boolean),
    ),
  ];
}

export type ProductWorkspace = {
  admin: {
    primaryProductCode: string;
    productCodes: string[];
    productAssignments?: SchoolProductAssignment[];
  };
  products: Product[];
  catalogProducts?: Array<{
    productCode: string;
    productName: string;
    structureType?: string;
    productGroup?: string;
    openAccess?: boolean;
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
  }>;
  scopes: ProductScope[];
  classes: {
    _id: string;
    classNumber: string;
    section: string;
    name?: string;
    productCode?: string;
  }[];
};

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("authToken");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
}

export async function deleteProduct(code: string): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(code)}`,
    { method: "DELETE", headers: authHeaders() },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, message: json.message || "Failed to delete product" };
  }
  return { ok: true };
}

export async function updateProduct(
  code: string,
  payload: Partial<
    Pick<
      Product,
      | "name"
      | "description"
      | "productGroup"
      | "openAccess"
      | "posterUrl"
      | "catalogClassNumbers"
      | "sameSubjectsForAllClasses"
      | "catalogSubjects"
      | "subjectsByClass"
      | "catalogCategories"
      | "structureType"
      | "isPremium"
      | "periodUseSubtopics"
    >
  >,
): Promise<{ ok: boolean; data?: Product; message?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/products/${encodeURIComponent(code)}`,
    { method: "PATCH", headers: authHeaders(), body: JSON.stringify(payload) },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Update failed" };
  return { ok: true, data: json.data };
}

// shortcut: only callers passing strict see failures (HUI-029); the other callers still read failure as []; switch them when their screens get error states.
export async function fetchProducts(opts?: { includeInactive?: boolean; strict?: boolean }): Promise<Product[]> {
  const qs = opts?.includeInactive ? "?all=1" : "";
  const res = await fetch(`${API_BASE_URL}/api/super-admin/products${qs}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    if (opts?.strict) throw loadFailed(res, "products");
    return [];
  }
  const json = await res.json();
  return json.data || [];
}

export async function uploadProductPoster(file: File): Promise<{ ok: boolean; posterUrl?: string; message?: string }> {
  const token = localStorage.getItem("authToken");
  const formData = new FormData();
  formData.append("poster", file);
  const base = (API_BASE_URL || "").replace(/\/$/, "");
  const res = await fetch(`${base}/api/super-admin/products/upload-poster`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token || ""}`,
    },
    body: formData,
  });
  const json = await res.json().catch(() => ({} as { posterUrl?: string; message?: string; success?: boolean }));
  if (!res.ok || json.success === false || !json.posterUrl) {
    return { ok: false, message: json.message || "Poster upload failed" };
  }
  return { ok: true, posterUrl: json.posterUrl as string };
}

export const ADMIN_HOME_UI_CACHE_KEY = "admin-home";

const ADMIN_WORKSPACE_CACHE_KEY = "admin-product-workspace";
const ADMIN_WORKSPACE_CACHE_TTL_MS = 5 * 60_000;

type WorkspaceCachePayload = { workspace: ProductWorkspace | null; at: number };

let adminWorkspaceMemCache: WorkspaceCachePayload | null = null;
let adminWorkspaceInflight: Promise<ProductWorkspace | null> | null = null;
let adminWorkspaceLiteInflight: Promise<ProductWorkspace | null> | null = null;

function storeAdminWorkspaceCache(workspace: ProductWorkspace | null) {
  const payload = { workspace, at: Date.now() };
  adminWorkspaceMemCache = payload;
  writeUiCache(ADMIN_WORKSPACE_CACHE_KEY, payload);
}

export function getCachedAdminProductWorkspace(
  schoolAdminId?: string | null,
): ProductWorkspace | null | undefined {
  if (schoolAdminId) return undefined;
  const now = Date.now();
  if (
    adminWorkspaceMemCache &&
    now - adminWorkspaceMemCache.at < ADMIN_WORKSPACE_CACHE_TTL_MS
  ) {
    return adminWorkspaceMemCache.workspace;
  }
  const stored = readUiCache<WorkspaceCachePayload>(ADMIN_WORKSPACE_CACHE_KEY);
  if (stored && now - stored.at < ADMIN_WORKSPACE_CACHE_TTL_MS) {
    adminWorkspaceMemCache = stored;
    return stored.workspace;
  }
  return undefined;
}

export function invalidateAdminProductWorkspaceCache(): void {
  adminWorkspaceMemCache = null;
  writeUiCache<WorkspaceCachePayload | null>(ADMIN_WORKSPACE_CACHE_KEY, null);
  writeUiCache(ADMIN_HOME_UI_CACHE_KEY, null);
  writeUiCache("teacher-home", null);
}

/** The signed-in school admin's own products, from their workspace. (`fetchProducts` reads a super-admin-only route.) */
export async function fetchSchoolAdminProducts(): Promise<Product[]> {
  const workspace = await fetchAdminProductWorkspace();
  if (!workspace) throw new HttpError(0, "Could not load products.");
  return workspace.products || [];
}

export async function fetchAdminProductWorkspace(
  schoolAdminId?: string | null,
  opts?: { force?: boolean; lite?: boolean },
): Promise<ProductWorkspace | null> {
  if (opts?.force && !schoolAdminId) {
    invalidateAdminProductWorkspaceCache();
  }

  if (!schoolAdminId && !opts?.force && !opts?.lite) {
    const cached = getCachedAdminProductWorkspace();
    if (cached !== undefined) return cached;
  }

  const baseUrl = schoolAdminId
    ? schoolAdminApiUrl("/products/workspace", schoolAdminId)
    : `${API_BASE_URL}/api/admin/products/workspace`;

  const params = new URLSearchParams();
  if (opts?.lite) params.set("lite", "1");
  if (opts?.force && !schoolAdminId) params.set("_", String(Date.now()));
  const query = params.toString();
  const url = query ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}${query}` : baseUrl;

  const run = async () => {
    const res = await fetch(url, {
      headers: authHeaders(),
      cache: opts?.force ? "no-store" : "default",
    });
    if (!res.ok) return null;
    const json = await res.json();
    const data = (json.data || null) as ProductWorkspace | null;

    // Lite summary is for fast UI paint only — never replace the full workspace cache.
    if (!schoolAdminId && data && !opts?.lite) {
      storeAdminWorkspaceCache(data);
    }

    return data;
  };

  if (!schoolAdminId) {
    const inflight = opts?.lite ? adminWorkspaceLiteInflight : adminWorkspaceInflight;
    if (!opts?.force && inflight) return inflight;

    const promise = run().finally(() => {
      if (opts?.lite) adminWorkspaceLiteInflight = null;
      else adminWorkspaceInflight = null;
    });

    if (opts?.lite) adminWorkspaceLiteInflight = promise;
    else adminWorkspaceInflight = promise;
    return promise;
  }

  return run();
}

/** Licensed products for a school — workspace first, then school-detail fallback. */
export async function fetchSchoolLicenseAssignments(
  schoolAdminId?: string | null,
): Promise<SchoolProductAssignment[]> {
  const workspace = await fetchAdminProductWorkspace(schoolAdminId);
  if (workspace?.admin?.productAssignments?.length) {
    return workspace.admin.productAssignments;
  }

  if (!schoolAdminId) return [];

  const detailRes = await fetch(
    `${API_BASE_URL}/api/super-admin/admins/${encodeURIComponent(schoolAdminId)}/school-detail`,
    { headers: authHeaders() },
  );
  if (detailRes.ok) {
    const detailJson = await detailRes.json();
    const rows = detailJson?.data?.productAssignments;
    if (Array.isArray(rows) && rows.length) return rows;
  }

  const listRes = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
    headers: authHeaders(),
  });
  if (listRes.ok) {
    const listJson = await listRes.json();
    const admins = Array.isArray(listJson) ? listJson : listJson.data || [];
    const match = admins.find(
      (a: { id?: string; adminUserId?: string }) =>
        String(a.id) === String(schoolAdminId) ||
        String(a.adminUserId) === String(schoolAdminId),
    );
    if (Array.isArray(match?.productAssignments) && match.productAssignments.length) {
      return match.productAssignments;
    }
  }

  return [];
}

export async function saveProductClassLicenses(
  productCode: string,
  classLicenses: { classId: string; maxStrength: number }[],
): Promise<boolean> {
  const res = await fetch(
    `${API_BASE_URL}/api/admin/products/${encodeURIComponent(productCode)}/licenses`,
    {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ classLicenses }),
    },
  );
  return res.ok;
}

export async function assignSchoolProducts(
  adminId: string,
  productCodes: string[],
  primaryProductCode?: string,
): Promise<boolean> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/products/schools/${adminId}/products`,
    {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ productCodes, primaryProductCode }),
    },
  );
  return res.ok;
}

export async function fetchClassCapacity(
  classId: string,
  productCode: string,
  schoolAdminId?: string | null,
): Promise<{
  licensed: boolean;
  maxStrength: number;
  currentCount: number;
  remaining: number;
  isFull: boolean;
  assignmentLabel?: string;
} | null> {
  const q = new URLSearchParams({ classId, productCode });
  const base = schoolAdminId
    ? `${API_BASE_URL}/api/super-admin/schools/${schoolAdminId}/products/capacity`
    : `${API_BASE_URL}/api/admin/products/capacity`;
  const res = await fetch(`${base}?${q}`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export function productLabel(code: string, products?: Pick<Product, "code" | "name">[]): string {
  const p = products?.find((x) => x.code === code);
  return p?.name || code.replace(/_/g, " ");
}

export function normalizeProductCode(code?: string | null): string {
  return String(code || "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "");
}

function normProductCode(code?: string | null): string {
  return normalizeProductCode(code);
}

type ProductSortable = {
  code?: string;
  productCode?: string;
  name?: string;
  productName?: string;
  sortOrder?: number;
};

/** Match Super Admin → Paths product rail order (`sortOrder`, then name). */
export function compareProductsByCatalogOrder(a: ProductSortable, b: ProductSortable): number {
  const oa = Number(a.sortOrder) || 0;
  const ob = Number(b.sortOrder) || 0;
  if (oa !== ob) return oa - ob;
  const na = String(a.name || a.productName || a.code || a.productCode || "");
  const nb = String(b.name || b.productName || b.code || b.productCode || "");
  return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
}

export function sortProductsByCatalogOrder<T extends ProductSortable>(products: T[]): T[] {
  return [...products].sort(compareProductsByCatalogOrder);
}

/** Sort licensed scope rows using full catalog metadata when available. */
export function sortLicensedProductsByCatalogOrder<T extends ProductSortable>(
  rows: T[],
  catalog?: Array<{ code?: string; sortOrder?: number; name?: string }>,
): T[] {
  if (!catalog?.length) return sortProductsByCatalogOrder(rows);
  const byCode = new Map(catalog.map((p) => [normProductCode(p.code), p]));
  return [...rows].sort((a, b) => {
    const codeA = normProductCode(a.productCode || a.code);
    const codeB = normProductCode(b.productCode || b.code);
    const pa = byCode.get(codeA);
    const pb = byCode.get(codeB);
    return compareProductsByCatalogOrder(
      { ...a, sortOrder: pa?.sortOrder ?? a.sortOrder, name: pa?.name ?? a.name ?? a.productName },
      { ...b, sortOrder: pb?.sortOrder ?? b.sortOrder, name: pb?.name ?? b.name ?? b.productName },
    );
  });
}

/** Licensed products/classes/subjects for school admin filters (same shape as teacher scope). */
function findWorkspaceProduct(
  workspace: ProductWorkspace | null,
  assignmentCode?: string,
  assignmentName?: string,
): Product | undefined {
  const catalog = workspace?.products || [];
  const normalized = normProductCode(assignmentCode);
  const exact = catalog.find((p) => normProductCode(p.code) === normalized);
  if (exact) return exact;
  const hit = matchPlatformProductCatalog(assignmentCode, assignmentName);
  if (!hit) return undefined;
  return catalog.find(
    (p) => matchPlatformProductCatalog(p.code, p.name)?.key === hit.key,
  );
}

export function buildSchoolAdminProductScope(
  workspace: ProductWorkspace | null,
): TeacherProductScope | null {
  if (!workspace) return null;

  const assignments = workspace.admin?.productAssignments || [];
  // Even with zero licenses, keep catalogProducts so “21st Century Skills” can show locked tiles.
  if (!assignments.length) {
    return {
      teacherId: "school-admin",
      products: [],
      catalogProducts: workspace.catalogProducts,
    };
  }

  const products = sortLicensedProductsByCatalogOrder(
    dedupeLicensedProductsByCatalog(
      assignments.map((a) => {
    const prod = findWorkspaceProduct(workspace, a.productCode, a.productCode);
    const isLevel = isLevelBasedProduct(prod);
    const slots: TeacherProductSlot[] = [];

    if (Array.isArray(a.classLicenses) && a.classLicenses.length) {
      for (const lic of a.classLicenses) {
        slots.push({
          classNumber: String(lic.classNumber),
          label: isLevel ? `Level ${lic.classNumber}` : `Class ${lic.classNumber}`,
          subjects: lic.subjects || [],
          tag: isLevel ? "categories" : "subjects",
        });
      }
    } else {
      const from = parseInt(String(a.classesFrom || ""), 10);
      const to = parseInt(String(a.classesTo || ""), 10);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        for (let n = Math.min(from, to); n <= Math.max(from, to); n++) {
          slots.push({
            classNumber: String(n),
            label: isLevel ? `Level ${n}` : `Class ${n}`,
            subjects: [],
            tag: isLevel ? "categories" : "subjects",
          });
        }
      }
    }

    const posterRaw = String(prod?.posterUrl || a.posterUrl || "").trim();
    const updatedAt = prod?.updatedAt || a.productUpdatedAt;

    return {
      productCode: a.productCode,
      productName:
        prod?.name || matchPlatformProductCatalog(a.productCode, prod?.name || a.productCode)?.name || a.productCode,
      structureType: isLevel ? "level_based" : "class_based",
      posterUrl: posterRaw || undefined,
      updatedAt,
      slots,
    };
  }),
    ),
    workspace?.products,
  );

  return { teacherId: "school-admin", products, catalogProducts: workspace?.catalogProducts };
}
