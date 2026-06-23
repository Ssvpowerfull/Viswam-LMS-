import type { Product } from "@/lib/products";

export function sameProductCode(a?: string | null, b?: string | null): boolean {
  return String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();
}

export function findProductByCode(
  products: Product[],
  code?: string | null,
): Product | undefined {
  if (!code) return undefined;
  return products.find((p) => sameProductCode(p.code, code));
}
