import { loadFailed } from "@/lib/http-error";
import { API_BASE_URL } from "@/lib/api-config";
import { teacherProductsLabel } from "@/lib/teacher-product-labels";

export type AdminTeacherRow = {
  id: string;
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  department?: string;
  productsLabel?: string;
  productNames?: string[];
  productAssignments?: {
    productCode: string;
    classLicenses?: { classNumber: string; subjects?: string[] }[];
  }[];
  assignedClassIds?: string[];
  subjects?: { name?: string }[];
  qualifications?: string;
  isActive?: boolean;
};

export type TeacherProductSummary = {
  productCode: string;
  productName: string;
  classCount: number;
  classLabels: string[];
};

function normProductCode(code?: string): string {
  return String(code || "").trim().toUpperCase();
}

export function summarizeTeacherAssignments(
  teacher: AdminTeacherRow,
  productCatalog?: { code?: string; name?: string; structureType?: string }[],
): { products: TeacherProductSummary[]; totalClasses: number; productsLabel: string } {
  const products: TeacherProductSummary[] = (teacher.productAssignments || []).map((assignment) => {
    const code = normProductCode(assignment.productCode);
    const prod = productCatalog?.find((p) => normProductCode(p.code) === code);
    const isLevel = prod?.structureType === "level_based";
    const classNumbers = (assignment.classLicenses || [])
      .map((lic) => String(lic.classNumber || "").trim())
      .filter(Boolean);
    return {
      productCode: code,
      productName: prod?.name || code,
      classCount: classNumbers.length,
      classLabels: classNumbers.map((n) => (isLevel ? `Level ${n}` : `Class ${n}`)),
    };
  });

  const assignmentClassCount = products.reduce((sum, row) => sum + row.classCount, 0);
  const legacyClassCount = teacher.assignedClassIds?.length ?? 0;
  const totalClasses = assignmentClassCount || legacyClassCount;

  return {
    products,
    totalClasses,
    productsLabel: teacherProductsLabel(teacher, productCatalog),
  };
}

export async function fetchAdminTeachers(): Promise<AdminTeacherRow[]> {
  const token = localStorage.getItem("authToken");
  const res = await fetch(`${API_BASE_URL}/api/admin/teachers`, {
    headers: {
      Authorization: `Bearer ${token || ""}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) throw loadFailed(res, "teachers");
  const raw = await res.json().catch(() => null);
  const arr = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.data)
      ? raw.data
      : Array.isArray(raw?.teachers)
        ? raw.teachers
        : [];
  return arr.map((t: AdminTeacherRow & { _id?: string }) => ({
    ...t,
    id: String(t.id || t._id || ""),
  }));
}
