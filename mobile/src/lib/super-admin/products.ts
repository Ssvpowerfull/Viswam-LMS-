import { saFetch } from './fetch';

export type Product = {
  _id?: string;
  code: string;
  name: string;
  description?: string;
  structureType?: 'class_based' | 'level_based';
  catalogClassNumbers?: string[];
  catalogSubjects?: string[];
  subjectsByClass?: Record<string, string[]>;
  catalogCategories?: string[];
  sameSubjectsForAllClasses?: boolean;
};

export function getProductClassNumbers(product?: Product | null): string[] {
  if (!product) return [];
  const nums = (product.catalogClassNumbers || [])
    .map((n) => String(n).replace(/\D/g, '') || String(n).trim())
    .filter(Boolean);
  if (nums.length) return [...new Set(nums)].sort((a, b) => Number(a) - Number(b));
  if (product.structureType === 'level_based') {
    const n = Math.max(1, (product.catalogCategories || []).length);
    return Array.from({ length: Math.min(n, 12) }, (_, i) => String(i + 1));
  }
  const hay = `${product.code} ${product.name}`;
  if (/ABACUS/i.test(hay)) return ['1', '2', '3'];
  return [];
}

export function getSubjectsForClass(product: Product | null, classNumber: string): string[] {
  if (!product) return [];
  if (product.structureType === 'level_based') return product.catalogCategories || [];
  const cn = String(classNumber).replace(/\D/g, '') || classNumber;
  if (product.sameSubjectsForAllClasses === false && product.subjectsByClass?.[cn]?.length) {
    return product.subjectsByClass[cn];
  }
  return product.catalogSubjects || [];
}

export function productLabel(code: string, products: Product[]): string {
  return products.find((p) => p.code === code)?.name || code;
}

export async function fetchProducts(): Promise<Product[]> {
  const res = await saFetch<Product[]>('/api/super-admin/products');
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

export async function createProduct(payload: {
  code: string;
  name: string;
  description?: string;
  structureType?: string;
  catalogClassNumbers?: string[];
  catalogSubjects?: string[];
}): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch('/api/super-admin/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateProduct(
  code: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/products/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function assignSchoolProducts(
  adminId: string,
  productCodes: string[],
  primaryProductCode?: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/products/schools/${adminId}/products`, {
    method: 'PUT',
    body: JSON.stringify({ productCodes, primaryProductCode }),
  });
  return { ok: res.ok, message: res.message };
}

export async function deleteProduct(code: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/products/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
  return { ok: res.ok, message: res.message };
}

export async function fetchProductCurriculum(code: string): Promise<{
  classes: { _id: string; classNumber: string; label?: string }[];
  subjects: { _id: string; name: string; classNumber?: string }[];
}> {
  const res = await saFetch<{
    classes?: { _id: string; classNumber: string; label?: string }[];
    subjects?: { _id: string; name: string; classNumber?: string }[];
  }>(`/api/super-admin/products/${encodeURIComponent(code)}/curriculum`);
  if (!res.ok) return { classes: [], subjects: [] };
  const d = res.data as { classes?: unknown[]; subjects?: unknown[] };
  return {
    classes: (d.classes || []) as { _id: string; classNumber: string; label?: string }[],
    subjects: (d.subjects || []) as { _id: string; name: string; classNumber?: string }[],
  };
}

export async function provisionProductCurriculum(
  code: string,
  opts?: { classNumbers?: string[] },
): Promise<boolean> {
  const res = await saFetch(`/api/super-admin/products/${encodeURIComponent(code)}/provision-curriculum`, {
    method: 'POST',
    body: JSON.stringify(opts || {}),
  });
  return res.ok;
}
