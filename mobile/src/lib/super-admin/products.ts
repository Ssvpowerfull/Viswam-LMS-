import { loadFailed } from '@/src/lib/http-error';
import { saFetch } from './fetch';
import { createListCache } from './list-cache';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { API_BASE_URL, getToken } from '@/src/lib/api';
import { matchPlatformProduct, productCodesMatchCatalog } from '@/src/lib/product-catalog';
import {
  resolveAbacusOttSubjectId,
  ABACUS_OTT_CURRICULUM_CLASS,
} from '@/src/lib/super-admin/abacus-ott-slots';

export type ProductStructureType = 'class_based' | 'level_based';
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
  structureType?: ProductStructureType;
  catalogClassNumbers?: string[];
  sameSubjectsForAllClasses?: boolean;
  catalogSubjects?: string[];
  subjectsByClass?: SubjectsByClass;
  catalogCategories?: string[];
  periodUseSubtopics?: boolean;
  sortOrder?: number;
};

export type ProductCatalogEdit = {
  structureType: ProductStructureType;
  catalogClassNumbers: string[];
  sameSubjectsForAllClasses: boolean;
  catalogSubjects: string[];
  subjectsByClass: SubjectsByClass;
  catalogCategories: string[];
};

export function normalizeClassNumber(value: string): string {
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return String(value).trim();
  return String(parseInt(digits, 10));
}

function sortNumericStrings(nums: string[]): string[] {
  return [...new Set(nums)].sort((a, b) => Number(a) - Number(b));
}

export function isLevelBasedProduct(product?: Product | null): boolean {
  return product?.structureType === 'level_based';
}

export function getProductLevelNumbers(product?: Product | null): string[] {
  if (!product || !isLevelBasedProduct(product)) return [];
  const nums = (product.catalogClassNumbers || []).map(normalizeClassNumber).filter(Boolean);
  return sortNumericStrings(nums);
}

/** Class or level slot numbers from catalog (parity with web). */
export function getProductClassNumbers(product?: Product | null): string[] {
  if (!product) return [];
  const nums = (product.catalogClassNumbers || []).map(normalizeClassNumber).filter(Boolean);
  if (nums.length) return sortNumericStrings(nums);
  if (product.sameSubjectsForAllClasses === false && product.subjectsByClass) {
    return sortNumericStrings(
      Object.keys(product.subjectsByClass).map(normalizeClassNumber).filter(Boolean),
    );
  }
  if (isLevelBasedProduct(product)) {
    const n = Math.max(1, (product.catalogCategories || []).length);
    return sortNumericStrings(
      Array.from({ length: Math.min(n, 12) }, (_, i) => String(i + 1)),
    );
  }
  const hay = `${product.code || ''} ${product.name || ''}`;
  if (/ABACUS/i.test(hay)) return ['1', '2', '3'];
  return [];
}

export function getSubjectsForClass(product: Product | null, classNumber: string): string[] {
  if (!product) return [];
  if (isLevelBasedProduct(product)) return product.catalogCategories || [];
  const cn = normalizeClassNumber(classNumber);
  if (product.sameSubjectsForAllClasses === false && product.subjectsByClass?.[cn]?.length) {
    return product.subjectsByClass[cn];
  }
  return product.catalogSubjects || [];
}

export function getProductCatalogTags(product?: Product | null): string[] {
  if (isLevelBasedProduct(product)) return product?.catalogCategories || [];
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
  'Mathematics',
  'Science',
  'English',
  'Hindi',
  'Social Studies',
  'Abacus',
  'Physics',
  'Chemistry',
  'Biology',
];

export type ProductMetaEdit = {
  name: string;
  description: string;
  productGroup: string;
  periodUseSubtopics: boolean;
  posterUrl: string;
};

export function productToMetaEdit(p: Product): ProductMetaEdit {
  return {
    name: p.name || '',
    description: p.description || '',
    productGroup: p.productGroup || '',
    periodUseSubtopics: !!p.periodUseSubtopics,
    posterUrl: p.posterUrl || '',
  };
}

export function productToEdit(p: Product): ProductCatalogEdit {
  const slotNumbers = isLevelBasedProduct(p)
    ? getProductLevelNumbers(p)
    : getProductClassNumbers(p);
  return {
    structureType: p.structureType || 'class_based',
    catalogClassNumbers: slotNumbers,
    sameSubjectsForAllClasses: p.sameSubjectsForAllClasses !== false,
    catalogSubjects: [...(p.catalogSubjects || [])],
    subjectsByClass: { ...(p.subjectsByClass || {}) },
    catalogCategories: [...(p.catalogCategories || [])],
  };
}

export function emptyProductCatalogEdit(): ProductCatalogEdit {
  return {
    structureType: 'class_based',
    catalogClassNumbers: [],
    sameSubjectsForAllClasses: true,
    catalogSubjects: [],
    subjectsByClass: {},
    catalogCategories: [],
  };
}

export function validateProductCatalog(edit: ProductCatalogEdit): string | null {
  if (!edit.catalogClassNumbers.length) {
    return edit.structureType === 'level_based'
      ? 'Add at least one level for this product.'
      : 'Add at least one class for this product.';
  }
  return null;
}

export function buildProductSavePayload(edit: ProductCatalogEdit): Record<string, unknown> {
  if (edit.structureType === 'level_based') {
    return {
      structureType: edit.structureType,
      catalogClassNumbers: edit.catalogClassNumbers,
      catalogCategories: edit.catalogCategories,
    };
  }
  return {
    structureType: edit.structureType,
    catalogClassNumbers: edit.catalogClassNumbers,
    sameSubjectsForAllClasses: edit.sameSubjectsForAllClasses,
    catalogSubjects: edit.sameSubjectsForAllClasses ? edit.catalogSubjects : [],
    subjectsByClass: edit.sameSubjectsForAllClasses ? {} : edit.subjectsByClass,
  };
}

export function productLabel(code: string, products: Product[]): string {
  const direct = products.find(
    (p) => productCodesMatchCatalog(code, p.code, p.name),
  );
  if (direct?.name) return direct.name;
  return matchPlatformProduct(code)?.name || code.replace(/_/g, ' ');
}

export type SchoolLicenseRow = {
  productCode: string;
  classesFrom?: string;
  classesTo?: string;
  classLicenses?: { classNumber: string; maxStrength?: number; subjects?: string[] }[];
};

export function classLicensedInAssignment(
  assignment: SchoolLicenseRow,
  classNumber: string,
): boolean {
  if (!assignment?.productCode) return false;
  const cn = normalizeClassNumber(classNumber);
  if (assignment.classLicenses?.length) {
    return assignment.classLicenses.some(
      (l) => normalizeClassNumber(l.classNumber) === cn,
    );
  }
  const fromRaw = String(assignment.classesFrom ?? '').trim();
  const toRaw = String(assignment.classesTo ?? '').trim();
  if (!fromRaw && !toRaw) return Boolean(cn);
  const n = parseInt(cn, 10);
  const from = parseInt(fromRaw, 10);
  const to = parseInt(toRaw, 10);
  if (!Number.isFinite(n) || !Number.isFinite(from) || !Number.isFinite(to)) return false;
  return n >= Math.min(from, to) && n <= Math.max(from, to);
}

export function productLabelsForClassNumber(
  classNumber: string | undefined,
  assignments: SchoolLicenseRow[],
  products: Product[],
): string[] {
  if (!classNumber) return [];
  return [
    ...new Set(
      assignments
        .filter((a) => classLicensedInAssignment(a, classNumber))
        .map((a) => productLabel(a.productCode, products)),
    ),
  ];
}

const productsCache = createListCache<Product>('super-admin:products');

/** Cached products (default active list) - for instant screen seeds; revalidate with fetchProducts. */
export function peekProductsCache(): Product[] | null {
  return productsCache.peek();
}

export async function hydrateProductsCache(): Promise<Product[] | null> {
  return productsCache.hydrate();
}

export function clearProductsCache(): void {
  productsCache.clear();
}

// shortcut: only callers passing strict see failures (HUI-096); the rest (labels, pickers) still read failure as [].
export async function fetchProducts(opts?: { includeInactive?: boolean; strict?: boolean }): Promise<Product[]> {
  const qs = opts?.includeInactive ? '?all=1' : '';
  const res = await saFetch<Product[]>(`/api/super-admin/products${qs}`);
  if (!res.ok && opts?.strict) throw loadFailed(res, 'products');
  const rows = res.ok && Array.isArray(res.data) ? res.data : [];
  if (rows.length && !opts?.includeInactive) {
    productsCache.persist(rows);
  }
  return rows;
}

export async function createProduct(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  message?: string;
}> {
  const res = await saFetch('/api/super-admin/products', {
    method: 'POST',
    body: JSON.stringify({ isPremium: true, ...payload }),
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

export async function uploadProductPoster(
  uri: string,
  name: string,
  mimeType: string,
): Promise<{ ok: boolean; posterUrl?: string; message?: string }> {
  const token = await getToken();
  const url = `${API_BASE_URL}/api/super-admin/products/upload-poster`;

  if (Platform.OS === 'web') {
    const fd = new FormData();
    fd.append('poster', {
      uri,
      name: name || 'poster.jpg',
      type: mimeType || 'image/jpeg',
    } as unknown as Blob);
    const res = await fetch(url, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = (await res.json().catch(() => ({}))) as { posterUrl?: string; message?: string };
    if (!res.ok || !json.posterUrl) {
      return { ok: false, message: json.message || 'Poster upload failed' };
    }
    return { ok: true, posterUrl: json.posterUrl };
  }

  const result = await FileSystem.uploadAsync(url, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: 'poster',
    mimeType: mimeType || 'image/jpeg',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  let json: { posterUrl?: string; message?: string } = {};
  try {
    json = JSON.parse(result.body) as typeof json;
  } catch {
    return { ok: false, message: 'Invalid server response' };
  }

  const httpOk = result.status >= 200 && result.status < 300;
  if (!httpOk || !json.posterUrl) {
    return { ok: false, message: json.message || `Upload failed (${result.status})` };
  }
  return { ok: true, posterUrl: json.posterUrl };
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
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(
    `/api/super-admin/products/${encodeURIComponent(code)}/provision-curriculum`,
    {
      method: 'POST',
      body: JSON.stringify(opts || {}),
    },
  );
  return { ok: res.ok, message: res.message };
}

export async function ensureAbacusOttSubjectId(
  code: string,
  level: string,
  classNumber: string = '1',
  category = '',
): Promise<{ ok: boolean; subjectId?: string; message?: string }> {
  const qs = new URLSearchParams({ level, classNumber });
  if (category.trim()) qs.set('abacusCategory', category.trim());
  let apiMessage = '';
  const getRes = await saFetch<{ subjectId?: string }>(
    `/api/super-admin/products/${encodeURIComponent(code)}/abacus-ott-subject?${qs.toString()}`,
  );
  apiMessage = String(getRes.message || '').trim();
  const getId = (getRes.data as { subjectId?: string })?.subjectId;
  if (getRes.ok && getId) {
    return { ok: true, subjectId: getId, message: getRes.message };
  }

  const postRes = await saFetch<{ subjectId?: string }>(
    `/api/super-admin/products/${encodeURIComponent(code)}/abacus-ott-subject`,
    {
      method: 'POST',
      body: JSON.stringify({
        level,
        classNumber,
        ...(category.trim() ? { abacusCategory: category.trim() } : {}),
      }),
    },
  );
  apiMessage = String(postRes.message || apiMessage || '').trim();
  const postId = (postRes.data as { subjectId?: string })?.subjectId;
  if (postRes.ok && postId) {
    return { ok: true, subjectId: postId, message: postRes.message };
  }

  const curriculum = await fetchProductCurriculum(code);
  const subjectId = resolveAbacusOttSubjectId(
    curriculum.subjects,
    level,
    classNumber || ABACUS_OTT_CURRICULUM_CLASS,
    category,
  );
  if (subjectId) return { ok: true, subjectId };

  return {
    ok: false,
    message: apiMessage || `Could not link Abacus level ${level}`,
  };
}
