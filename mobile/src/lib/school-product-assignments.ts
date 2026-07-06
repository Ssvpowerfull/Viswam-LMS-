import {
  getProductClassNumbers,
  getSubjectsForClass,
  isLevelBasedProduct,
  type Product,
} from '@/src/lib/super-admin/products';

export type ClassStrengthSlot = {
  classNumber: string;
  maxStrength: string;
  enabled: boolean;
  subjects: string[];
};

export type ProductAssignmentRow = {
  id: string;
  productCode: string;
  classSlots: ClassStrengthSlot[];
};

export type ProductAssignmentApi = {
  productCode: string;
  classesFrom: string;
  classesTo: string;
  maxStrength: number;
  classLicenses: { classNumber: string; maxStrength: number; subjects?: string[] }[];
};

function slotLabel(product: Product | undefined, classNumber: string) {
  return isLevelBasedProduct(product) ? `Level ${classNumber}` : `Class ${classNumber}`;
}

function slotsFromProduct(product: Product | undefined): ClassStrengthSlot[] {
  const nums = getProductClassNumbers(product);
  return nums.map((classNumber) => ({
    classNumber,
    maxStrength: '',
    enabled: true,
    subjects: product ? getSubjectsForClass(product, classNumber) : [],
  }));
}

function slotsFromLegacyRow(
  row: Partial<ProductAssignmentRow> & {
    classesFrom?: string;
    classesTo?: string;
    maxStrength?: string | number;
    classLicenses?: { classNumber: string; maxStrength: number; subjects?: string[] }[];
  },
  product?: Product,
): ClassStrengthSlot[] {
  if (row.classLicenses?.length) {
    const licensed = row.classLicenses.map((l) => ({
      classNumber: String(l.classNumber),
      maxStrength: String(l.maxStrength ?? ''),
      enabled: true,
      subjects:
        Array.isArray(l.subjects) && l.subjects.length
          ? [...l.subjects]
          : product
            ? getSubjectsForClass(product, String(l.classNumber))
            : [],
    }));
    const licensedNums = new Set(licensed.map((s) => s.classNumber));
    const extra =
      product
        ? getProductClassNumbers(product)
            .filter((n) => !licensedNums.has(n))
            .map((classNumber) => ({
              classNumber,
              maxStrength: '',
              enabled: false,
              subjects: getSubjectsForClass(product, classNumber),
            }))
        : [];
    return [...licensed, ...extra];
  }
  if (row.classSlots?.length) return row.classSlots;
  if (product && getProductClassNumbers(product).length) {
    return slotsFromProduct(product);
  }
  const from = parseInt(String(row.classesFrom || '1'), 10);
  const to = parseInt(String(row.classesTo || '10'), 10);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const maxStrength = String(row.maxStrength ?? '');
  const slots: ClassStrengthSlot[] = [];
  for (let n = lo; n <= hi; n++) {
    slots.push({
      classNumber: String(n),
      maxStrength,
      enabled: true,
      subjects: product ? getSubjectsForClass(product, String(n)) : [],
    });
  }
  return slots;
}

export function newProductAssignmentRow(productCode = '', product?: Product): ProductAssignmentRow {
  return {
    id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    productCode,
    classSlots: productCode && product ? slotsFromProduct(product) : [],
  };
}

export function assignmentToApiPayload(row: ProductAssignmentRow): ProductAssignmentApi | null {
  if (!row.productCode?.trim()) return null;
  const enabled = row.classSlots.filter((s) => s.enabled && Number(s.maxStrength) > 0);
  if (!enabled.length) return null;
  const nums = enabled.map((s) => parseInt(s.classNumber, 10)).filter((n) => Number.isFinite(n));
  if (!nums.length) return null;
  const classLicenses = enabled.map((s) => {
    const license: { classNumber: string; maxStrength: number; subjects?: string[] } = {
      classNumber: s.classNumber,
      maxStrength: Math.floor(Number(s.maxStrength)),
    };
    if (s.subjects?.length) license.subjects = [...s.subjects];
    return license;
  });
  return {
    productCode: row.productCode,
    classesFrom: String(Math.min(...nums)),
    classesTo: String(Math.max(...nums)),
    maxStrength: classLicenses[0].maxStrength,
    classLicenses,
  };
}

export function deriveProductsFromAssignments(rows: ProductAssignmentRow[]) {
  const valid = rows.map(assignmentToApiPayload).filter((r): r is ProductAssignmentApi => !!r);
  const productCodes = [...new Set(valid.map((r) => r.productCode))];
  const primaryProductCode = valid[0]?.productCode || productCodes[0] || '';
  return { productCodes, primaryProductCode, validAssignments: valid };
}

export function normalizeAssignmentsFromApi(
  assignments:
    | (ProductAssignmentRow & {
        classLicenses?: { classNumber: string; maxStrength: number; subjects?: string[] }[];
      })[]
    | undefined,
  productCodes: string[] | undefined,
  catalogProducts: Product[] = [],
): ProductAssignmentRow[] {
  if (assignments?.length) {
    return assignments.map((a, i) => {
      const product = catalogProducts.find((p) => p.code === a.productCode);
      return {
        id: a.id || `row-${i}`,
        productCode: a.productCode || '',
        classSlots: slotsFromLegacyRow(a, product),
      };
    });
  }
  if (!productCodes?.length) return [newProductAssignmentRow()];
  return productCodes.map((code) => {
    const product = catalogProducts.find((p) => p.code === code);
    return newProductAssignmentRow(code, product);
  });
}

export const DEFAULT_CLASS_MAX_STRENGTH = '40';

export function prepareAssignmentRowsForSave(
  rows: ProductAssignmentRow[],
  catalogProducts: Product[] = [],
  defaultStrength?: string,
): ProductAssignmentRow[] {
  const userDefault = String(defaultStrength || '').trim();
  let prepared = applyDefaultStrengthToRows(rows, userDefault, 'empty');
  if (!deriveProductsFromAssignments(prepared).validAssignments.length) {
    prepared = applyDefaultStrengthToRows(prepared, DEFAULT_CLASS_MAX_STRENGTH, 'empty');
  }
  return prepared.map((row) => {
    const product = catalogProducts.find((p) => p.code === row.productCode);
    if (!product) return row;
    return {
      ...row,
      classSlots: row.classSlots.map((slot) => {
        if (!slot.enabled) return slot;
        const available = getSubjectsForClass(product, slot.classNumber);
        if (available.length && !slot.subjects?.length) {
          return { ...slot, subjects: [...available] };
        }
        return slot;
      }),
    };
  });
}

/** Fill enabled class slots with the default max-students value. */
export function applyDefaultStrengthToRows(
  rows: ProductAssignmentRow[],
  defaultStrength: string,
  mode: 'empty' | 'all' = 'empty',
): ProductAssignmentRow[] {
  const n = String(defaultStrength || '').trim();
  if (!n || Number(n) <= 0) return rows;
  return rows.map((row) => ({
    ...row,
    classSlots: row.classSlots.map((slot) => {
      if (!slot.enabled) return slot;
      if (mode === 'all' || !String(slot.maxStrength).trim()) {
        return { ...slot, maxStrength: n };
      }
      return slot;
    }),
  }));
}

export { slotLabel, slotsFromProduct };
