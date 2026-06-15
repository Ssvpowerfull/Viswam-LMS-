import type { Product } from '@/src/lib/super-admin/products';

export function sameProductCode(a?: string | null, b?: string | null): boolean {
  return String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase();
}

export function findProductByCode(
  products: Product[],
  code?: string | null,
): Product | undefined {
  if (!code) return undefined;
  return products.find((p) => sameProductCode(p.code, code));
}

/** Keep list when a silent refresh returns empty (likely API error). */
export function mergeListOnRefresh<T>(prev: T[], next: T[], silent: boolean): T[] {
  if (next.length) return next;
  if (silent && prev.length) return prev;
  return next;
}
