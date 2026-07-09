import { API_BASE_URL } from "@/lib/api-config";
import { schoolAdminApiUrl } from "@/lib/school-admin-api";
import { extractPlainSubjectName, uniqueCatalogSubjectFilterLabels } from "@/lib/subject-names";

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("authToken");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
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
    slots: TeacherProductSlot[];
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
    contentType?: string;
    contentChannel?: string;
    classNumber?: string;
    productCode?: string;
  }>;
};

export async function fetchTeacherDashboard(): Promise<{
  stats?: Record<string, number>;
  productScope?: TeacherProductScope | null;
  assignedClasses?: unknown[];
  teacherSubjects?: unknown[];
} | null> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/dashboard`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchTeacherProductScope(): Promise<TeacherProductScope | null> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/product-scope`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchTeacherLearningPaths(
  subjectId?: string,
): Promise<TeacherLearningSubject[]> {
  const q = subjectId && subjectId !== "all" ? `?subject=${encodeURIComponent(subjectId)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/teacher/learning-paths/content${q}`, {
    headers: authHeaders(),
  });
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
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
  if (!res.ok) return [];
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
