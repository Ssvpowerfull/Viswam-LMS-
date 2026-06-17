import { productLabel, type Product } from '@/lib/products';

type TeacherProductSource = {
  department?: string;
  productsLabel?: string;
  productNames?: string[];
  productAssignments?: { productCode: string }[];
};

/** All licensed product names for a teacher (not just legacy department). */
export function teacherProductsLabel(
  teacher: TeacherProductSource,
  catalog?: Product[],
): string {
  if (teacher.productsLabel?.trim()) return teacher.productsLabel.trim();
  if (teacher.productNames?.length) return teacher.productNames.join(' · ');
  const codes = [
    ...new Set(
      (teacher.productAssignments || [])
        .map((row) => String(row.productCode || '').trim())
        .filter(Boolean),
    ),
  ];
  if (codes.length) {
    return codes.map((code) => productLabel(code, catalog)).join(' · ');
  }
  return teacher.department?.trim() || '';
}
