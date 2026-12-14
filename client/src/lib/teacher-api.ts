import { HttpError, loadFailed } from "@/lib/http-error";
import { API_BASE_URL } from "@/lib/api-config";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";
import { schoolAdminApiUrl } from "@/lib/school-admin-api";
import { sortLearningPathContentRows } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { extractPlainSubjectName, uniqueCatalogSubjectFilterLabels } from "@/lib/subject-names";
import { writeUiCache } from "@/lib/desktop/ui-cache";

const TEACHER_PATHS_UI_CACHE_KEY = "teacher-my-classes";
const ADMIN_PATHS_UI_CACHE_KEY = "admin-my-programs";

function warmTeacherPathsCache(rows: LearningPathContentRow[]) {
  if (!rows.length) return;
  writeUiCache(TEACHER_PATHS_UI_CACHE_KEY, rows);
}

function warmAdminPathsCache(rows: LearningPathContentRow[]) {
  if (!rows.length || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(ADMIN_PATHS_UI_CACHE_KEY, JSON.stringify(rows));
  } catch {
    /* ignore */
  }
}

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("authToken");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
}

/** Share one in-flight network request across concurrent callers (home prefetch + My Programs). */
const inflightRequests = new Map<string, Promise<unknown>>();

function coalesceRequest<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = run().finally(() => {
    if (inflightRequests.get(key) === promise) inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
}

export type TeacherProductSlot = {
  classNumber: string;
  label: string;
  subjects: string[];
  tag: "subjects" | "categories";
};

export type TeacherProductScope = {
  teacherId: string;
  products: {
    productCode: string;
    productName: string;
    structureType: "class_based" | "level_based";
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
    slots: TeacherProductSlot[];
  }[];
  catalogProducts?: {
    productCode: string;
    productName: string;
    structureType?: string;
    productGroup?: string;
    openAccess?: boolean;
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
  }[];
};

export type TeacherLearningSubject = {
  _id: string;
  name: string;
  classNumber?: string;
  productCode?: string;
  vishwamEduContent?: Array<{
    _id: string;
    title?: string;
    fileUrl?: string;
    fileUrls?: string[];
    youtubeUrl?: string;
    contentType?: string;
    type?: string;
    contentChannel?: string;
    classNumber?: string;
    productCode?: string;
    chapter?: string;
    module?: string;
    topic?: string;
    abacusCategory?: string;
    abacusLevel?: string;
    pathTopicFolderId?: string;
    catalogOrder?: number;
    createdAt?: string;
    subject?: { name?: string };
  }>;
};

function subjectNameFromLearningRow(row: unknown, fallback = ""): string {
  const r = row as {
    subject?: { name?: string } | string;
    name?: string;
  };
  if (typeof r.subject === "object" && r.subject?.name) {
    return extractPlainSubjectName(r.subject.name);
  }
  if (typeof r.subject === "string") return extractPlainSubjectName(r.subject);
  return extractPlainSubjectName(fallback || r.name || "");
}

/** Normalize teacher learning-path API payload to flat rows (desktop + web My Programs). */
export function flattenTeacherLearningPathPayload(data: unknown[]): LearningPathContentRow[] {
  if (!data.length) return [];

  const first = data[0] as Record<string, unknown>;
  const isFlatRow =
    first &&
    !Array.isArray(first.vishwamEduContent) &&
    Boolean(first._id || first.id);

  if (isFlatRow) {
    return sortLearningPathContentRows(
      data.map((row) => {
        const r = row as LearningPathContentRow & {
          contentType?: string;
          id?: string;
        };
        return {
          _id: String(r._id || r.id),
          title: r.title,
          type: r.type || r.contentType,
          fileUrl: r.fileUrl,
          fileUrls: r.fileUrls,
          youtubeUrl: r.youtubeUrl,
          classNumber:
            r.classNumber ||
            (typeof r.subject === "object" ? r.subject?.classNumber : undefined),
          productCode:
            r.productCode ||
            (typeof r.subject === "object" ? r.subject?.productCode : undefined),
          contentChannel: r.contentChannel,
          chapter: r.chapter,
          module: r.module,
          topic: r.topic,
          abacusCategory: r.abacusCategory,
          abacusLevel: r.abacusLevel,
          pathTopicFolderId: normalizePathTopicFolderId(r.pathTopicFolderId),
          catalogOrder: r.catalogOrder,
          createdAt: r.createdAt,
          subject: { name: subjectNameFromLearningRow(r) },
        };
      }),
    );
  }

  const flat: LearningPathContentRow[] = [];
  for (const subj of data as TeacherLearningSubject[]) {
    const groupName = subj.name || "";
    for (const it of subj.vishwamEduContent || []) {
      flat.push({
        _id: String(it._id),
        title: it.title,
        type: it.type || it.contentType,
        fileUrl: it.fileUrl,
        fileUrls: it.fileUrls,
        youtubeUrl: it.youtubeUrl,
        classNumber: it.classNumber || subj.classNumber,
        productCode: it.productCode || subj.productCode,
        contentChannel: it.contentChannel,
        chapter: it.chapter,
        module: it.module,
        topic: it.topic,
        abacusCategory: it.abacusCategory,
        abacusLevel: it.abacusLevel,
        pathTopicFolderId: normalizePathTopicFolderId(it.pathTopicFolderId),
        catalogOrder: it.catalogOrder,
        createdAt: it.createdAt,
        subject: { name: subjectNameFromLearningRow(it, groupName) },
      });
    }
  }
  return sortLearningPathContentRows(flat);
}

export async function fetchTeacherLearningPathRows(
  subjectId?: string,
): Promise<LearningPathContentRow[]> {
  const key = `teacher-rows:${subjectId || "all"}`;
  return coalesceRequest(key, async () => {
    const payload = await fetchTeacherLearningPaths(subjectId);
    return flattenTeacherLearningPathPayload(payload);
  });
}

/** Warm My Programs content while the user is still on Home. */
export function prefetchTeacherLearningPathRows(): void {
  void fetchTeacherLearningPathRows().then(warmTeacherPathsCache).catch(() => {});
}

export async function fetchAdminLearningPathRows(): Promise<LearningPathContentRow[]> {
  return coalesceRequest("admin-rows", async () => {
    // Read path — no ?sync=1 (provisioning belongs in license/setup flows, not every browse).
    const res = await fetch(`${API_BASE_URL}/api/admin/learning-paths/content`, {
      headers: authHeaders(),
      cache: "no-store",
    });
    if (!res.ok) throw loadFailed(res, "learning paths");
    const json = await res.json().catch(() => ({}));
    const rows = json.data || json || [];
    if (!Array.isArray(rows)) return [];
    return sortLearningPathContentRows(
      (rows as LearningPathContentRow[]).map((row) => ({
        ...row,
        pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
      })),
    );
  });
}

/** Warm school-admin My Programs while the user is still on Home. */
export function prefetchAdminLearningPathRows(): void {
  void fetchAdminLearningPathRows().then(warmAdminPathsCache).catch(() => {});
}

export async function fetchTeacherDashboard(): Promise<{
  stats?: Record<string, number>;
  productScope?: TeacherProductScope | null;
  assignedClasses?: unknown[];
  teacherSubjects?: unknown[];
} | null> {
  return coalesceRequest("teacher-dashboard", async () => {
    const res = await fetch(`${API_BASE_URL}/api/teacher/dashboard`, {
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data || null;
  });
}

/** Code and name of the teacher's own products, for labels. (`fetchProducts` reads a super-admin-only route.) */
export async function fetchTeacherProductNames(): Promise<{ code: string; name: string }[]> {
  const scope = await fetchTeacherProductScope();
  if (!scope) throw new HttpError(0, "Could not load your products.");
  return scope.products.map((p) => ({ code: p.productCode, name: p.productName }));
}

export async function fetchTeacherProductScope(): Promise<TeacherProductScope | null> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/product-scope`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

// shortcut: only callers passing strict see failures (HUI-061); the rest still read failure as []; switch them when their screens get error states.
export async function fetchTeacherLearningPaths(
  subjectId?: string,
  opts?: { strict?: boolean },
): Promise<TeacherLearningSubject[]> {
  const key = `teacher-paths:${subjectId || "all"}${opts?.strict ? ":strict" : ""}`;
  return coalesceRequest(key, async () => {
    const q = subjectId && subjectId !== "all" ? `?subject=${encodeURIComponent(subjectId)}` : "";
    const res = await fetch(`${API_BASE_URL}/api/teacher/learning-paths/content${q}`, {
      headers: authHeaders(),
      cache: "no-store",
    });
    if (!res.ok) {
      if (opts?.strict) throw loadFailed(res, "learning content");
      return [];
    }
    const json = await res.json();
    return Array.isArray(json.data) ? json.data : [];
  });
}

export type TeacherSchoolPeriod = {
  id: string;
  productCode?: string;
  label: string;
  sortOrder: number;
  description?: string;
  contents: Array<{
    id: string;
    title: string;
    subjectName?: string;
    classNumber?: string;
    type?: string;
    contentChannel?: string;
    fileUrl?: string;
  }>;
  subtopics?: Array<{
    id: string;
    label: string;
    sortOrder: number;
    description?: string;
    contents: TeacherSchoolPeriod["contents"];
  }>;
  completedContentIds?: string[];
  completedCount?: number;
  isPeriodComplete?: boolean;
  canMarkPeriodComplete?: boolean;
  periodUseSubtopics?: boolean;
};

export async function fetchTeacherPeriods(productCode?: string): Promise<TeacherSchoolPeriod[]> {
  const q =
    productCode && productCode !== "all"
      ? `?productCode=${encodeURIComponent(productCode)}`
      : "";
  const res = await fetch(`${API_BASE_URL}/api/teacher/periods${q}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw loadFailed(res, "periods");
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function toggleTeacherPeriodContent(
  periodId: string,
  contentId: string,
  completed: boolean,
): Promise<TeacherSchoolPeriod[]> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/periods/${periodId}/progress`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ contentId, completed }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Failed to update");
  return json.data || [];
}

export async function markTeacherPeriodComplete(periodId: string): Promise<TeacherSchoolPeriod[]> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/periods/${periodId}/mark-complete`, {
    method: "POST",
    headers: authHeaders(),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Failed to mark complete");
  return json.data || [];
}

export async function restudyTeacherPeriod(periodId: string): Promise<TeacherSchoolPeriod[]> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/periods/${periodId}/restudy`, {
    method: "POST",
    headers: authHeaders(),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Failed to reset");
  return json.data || [];
}

export async function saveTeacherProductAssignments(
  teacherId: string,
  productAssignments: { productCode: string; classLicenses: { classNumber: string; subjects: string[] }[] }[],
  schoolAdminId?: string | null,
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(
    schoolAdminApiUrl(`/teachers/${teacherId}/product-assignments`, schoolAdminId),
    {
      method: "PUT",
      headers: authHeaders(),
      body: JSON.stringify({ productAssignments }),
    },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Save failed" };
  return { ok: true, message: json.message };
}

export function normalizeTeacherProductCode(code?: string | null): string {
  return String(code || "").trim().toUpperCase();
}

export function teacherProductsForFilter(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
) {
  const all = productScope?.products || [];
  if (selectedProduct === "all") return all;
  const want = normalizeTeacherProductCode(selectedProduct);
  return all.filter((p) => normalizeTeacherProductCode(p.productCode) === want);
}

export function teacherClassOptionsFromScope(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
): string[] {
  const set = new Set<string>();
  for (const product of teacherProductsForFilter(productScope, selectedProduct)) {
    for (const slot of product.slots || []) {
      if (slot.classNumber) set.add(String(slot.classNumber));
    }
  }
  return [...set].sort((a, b) => {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

export function teacherSubjectOptionsFromScope(
  productScope: TeacherProductScope | null,
  selectedProduct: string,
  classFilter: string,
): string[] {
  const set = new Set<string>();
  for (const product of teacherProductsForFilter(productScope, selectedProduct)) {
    for (const slot of product.slots || []) {
      if (classFilter !== "all" && String(slot.classNumber) !== classFilter) continue;
      for (const name of slot.subjects || []) {
        const trimmed = String(name || "").trim();
        if (trimmed) set.add(trimmed);
      }
    }
  }
  return uniqueCatalogSubjectFilterLabels([...set]);
}

export function teacherPeriodMatchesFilters(
  period: { contents?: Array<{ classNumber?: string; subjectName?: string }> },
  classFilter: string,
  subjectFilter: string,
): boolean {
  const contents = period.contents || [];
  if (!contents.length) return false;
  if (classFilter === "all" && subjectFilter === "all") return true;
  return contents.some((item) => {
    if (classFilter !== "all" && String(item.classNumber || "") !== classFilter) return false;
    if (subjectFilter !== "all") {
      const sub = extractPlainSubjectName(String(item.subjectName || "")).trim();
      const want = extractPlainSubjectName(subjectFilter).trim();
      if (sub.toLowerCase() !== want.toLowerCase()) return false;
    }
    return true;
  });
}
