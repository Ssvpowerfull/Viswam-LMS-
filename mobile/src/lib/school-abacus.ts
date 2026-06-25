import { getProductClassNumbers, type Product } from '@/src/lib/super-admin/products';

export function isAbacusProductRef(codeOrProduct: string | Product): boolean {
  if (typeof codeOrProduct === 'object') {
    return /abacus/i.test(`${codeOrProduct.code} ${codeOrProduct.name || ''}`);
  }
  return /abacus/i.test(String(codeOrProduct || ''));
}

export function schoolHasAbacusProduct(codes?: Array<string | undefined>): boolean {
  return (codes || []).some((c) => isAbacusProductRef(String(c || '')));
}

export function schoolHasViswamBookProducts(
  codes?: Array<string | undefined>,
  assignments?: { productCode?: string }[],
): boolean {
  if ((codes || []).some((c) => !isAbacusProductRef(String(c || '')))) return true;
  return (assignments || []).some((a) => !isAbacusProductRef(a.productCode));
}

export function filterBookProducts(products: Product[]): Product[] {
  return products.filter((p) => !isAbacusProductRef(p));
}

export function findAbacusProductCode(products: Product[]): string {
  return products.find((p) => isAbacusProductRef(p))?.code || 'ABACUS';
}

/** Minimal license row when Abacus is toggled on separately from book products. */
export function buildAbacusProductAssignment(
  products: Product[],
  maxStrength = 40,
): {
  productCode: string;
  classesFrom: string;
  classesTo: string;
  maxStrength: number;
  classLicenses: { classNumber: string; maxStrength: number }[];
} {
  const code = findAbacusProductCode(products);
  const product = products.find((p) => p.code === code);
  const levels = getProductClassNumbers(product);
  const slots = levels.length ? levels : ['1', '2', '3'];
  const strength = Math.max(1, maxStrength);
  return {
    productCode: code,
    classesFrom: slots[0],
    classesTo: slots[slots.length - 1],
    maxStrength: strength,
    classLicenses: slots.map((classNumber) => ({
      classNumber,
      maxStrength: strength,
    })),
  };
}
