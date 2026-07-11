import {
  fetchAbacusCatalog,
  sanitizeAbacusCatalog,
  type AbacusCategory,
} from "@/lib/abacus-api";
import { isAbacusProductRef } from "@/lib/abacus-product";
import { normalizeClassNumber } from "@/lib/products";

export type AbacusOttChip = { id: string; label: string; key: string };

/** Internal curriculum slot — level subjects are stored per class; OTT uses slot 1. */
export const ABACUS_OTT_CURRICULUM_CLASS = "1";

export function sortAbacusOttClassNumbers(classNums: string[]): string[] {
  return [...new Set(classNums.map((n) => String(n).trim()).filter(Boolean))].sort(
    (a, b) => Number(a) - Number(b),
  );
}

/** Stored subject name for Abacus OTT rows, e.g. SJ1_4. */
export function abacusOttSubjectName(level: string, classNum: string): string {
  return `${String(level).trim()}_${String(classNum).trim()}`;
}

/** Level portion of stored Abacus subject name (e.g. SJ1_4 → SJ1). */
export function abacusLevelFromStoredSubjectName(name: string, classNum: string): string {
  const base = String(name || "").split("__deleted__")[0].trim();
  const suffix = `_${String(classNum).trim()}`;
  if (base.endsWith(suffix)) return base.slice(0, -suffix.length);
  return "";
}

export function resolveAbacusOttSubjectId(
  subjects: { _id: string; name: string; classNumber?: string }[],
  level: string,
  classNum: string = ABACUS_OTT_CURRICULUM_CLASS,
): string {
  if (!classNum || !level) return "";
  const cn = String(classNum).trim();
  const lvl = String(level).trim();
  const stored = abacusOttSubjectName(lvl, cn);
  const row = subjects.find((s) => {
    if (normalizeClassNumber(String(s.classNumber ?? "")) !== cn) return false;
    if (s.name === stored) return true;
    return abacusLevelFromStoredSubjectName(s.name, cn).toLowerCase() === lvl.toLowerCase();
  });
  return row?._id || "";
}

export function buildAbacusCategoryChips(catalog: AbacusCategory[]): AbacusOttChip[] {
  return sanitizeAbacusCatalog(catalog).map((c) => ({
    id: c.name,
    label: c.name,
    key: `abacus-cat-${c.name}`,
  }));
}

export function buildAbacusLevelChips(
  catalog: AbacusCategory[],
  category: string,
): AbacusOttChip[] {
  const cat = sanitizeAbacusCatalog(catalog).find(
    (c) => c.name.toLowerCase() === String(category || "").trim().toLowerCase(),
  );
  return (cat?.levels || []).map((level) => ({
    id: level,
    label: level,
    key: `abacus-lvl-${category}-${level}`,
  }));
}

export function abacusOttSelectionLabel(category: string, level: string): string {
  if (!category && !level) return "";
  if (!level) return category;
  if (!category) return level;
  return `${category} · ${level}`;
}

export function isAbacusOttProduct(
  productCode?: string,
  productName?: string,
): boolean {
  return isAbacusProductRef(productCode, productName);
}

export async function loadAbacusOttCatalog(): Promise<AbacusCategory[]> {
  try {
    return sanitizeAbacusCatalog(await fetchAbacusCatalog());
  } catch {
    return [];
  }
}
