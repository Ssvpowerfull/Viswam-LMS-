import { normalizeProductCode } from '../constants/products.js';

/** Keep in sync with client/mobile PLATFORM_PRODUCT_CATALOG aliases. */
export const PLATFORM_PRODUCT_CATALOG = [
  {
    key: 'eel',
    canonicalCode: 'EEL',
    aliases: ['eel', 'experiential english', 'english learning'],
    name: 'EEL',
  },
  {
    key: 'iit_prime',
    canonicalCode: 'IIT_PRIME',
    aliases: ['iit prime', 'iit_prime', 'iitprime', 'prime+', 'prime', 'competency oriented'],
    name: 'IIT Prime',
  },
  {
    key: 'iit_risers',
    canonicalCode: 'IIT_RISERS',
    aliases: ['iit risers', 'iit_risers', 'iitrisers', 'risers+', 'risers', 'concept oriented'],
    name: 'IIT Risers',
  },
  {
    key: 'iit_winners',
    canonicalCode: 'IIT_WINNERS',
    aliases: ['iit winners', 'iit_winners', 'iitwinners', 'winners+', 'winners', 'competitive oriented'],
    name: 'IIT Winners',
  },
  {
    key: 'cba',
    canonicalCode: 'CBA',
    aliases: ['cba'],
    name: 'CBA',
  },
  {
    key: 'abacus',
    canonicalCode: 'ABACUS',
    aliases: ['abacus', 'abacus_level', 'abacus level'],
    name: 'Abacus',
  },
  {
    key: 'vedic_math',
    canonicalCode: 'VEDIC_MATH',
    aliases: ['vedic math', 'vedic_math', 'vedic', 'vedicmath'],
    name: 'Vedic Math',
  },
  {
    key: 'brain_bytes',
    canonicalCode: 'BRAIN_BYTES',
    aliases: ['brain bytes', 'brain_bytes', 'brainbytes', 'ab'],
    name: 'Brain Bytes',
  },
  {
    key: 'financial_literacy',
    canonicalCode: 'FINANCIAL_LITERACY',
    aliases: [
      'fle',
      'financial literacy',
      'entrepreneurship',
      'financial_literacy',
      'financial_literacy__entrepreneur',
    ],
    name: 'Financial Literacy & Entrepreneurship',
  },
  {
    key: 'reasoning_aptitude',
    canonicalCode: 'REASONING_APTITUDE',
    aliases: ['reasoning', 'aptitude', 'reasoning & aptitude'],
    name: 'Reasoning & Aptitude',
  },
];

function productHaystack(code, name) {
  return `${code || ''} ${name || ''}`.toLowerCase().replace(/[_-]+/g, ' ');
}

function normalizeAliasCode(alias) {
  return String(alias || '')
    .toUpperCase()
    .trim()
    .replace(/\+/g, 'PLUS')
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

/** Exact code match — avoids RISERS_1_0 being swallowed by the "risers" alias. */
function codeMatchesAlias(normalizedCode, alias) {
  const aliasCode = normalizeAliasCode(alias);
  if (!aliasCode || !normalizedCode) return false;
  if (normalizedCode === aliasCode) return true;
  const compact = (s) => s.replace(/_/g, '');
  return compact(normalizedCode) === compact(aliasCode);
}

function entryMatchesProduct(code, name, entry) {
  const normalized = normalizeProductCode(code);
  if (!normalized && !String(name || '').trim()) return false;

  for (const alias of entry.aliases) {
    if (codeMatchesAlias(normalized, alias)) return true;
  }

  const hay = productHaystack(code, name);
  for (const alias of entry.aliases) {
    const phrase = String(alias).replace(/[_-]+/g, ' ').trim().toLowerCase();
    // Short tokens (risers, prime, eel) are code-only — not substring matches.
    if (!phrase.includes(' ') && phrase.length < 12) continue;
    if (hay.includes(phrase)) return true;
  }
  return false;
}

/** Match licensed product to a catalog program (strict — versioned lines stay separate). */
export function matchPlatformProduct(code, name) {
  let best = null;
  let bestLen = 0;
  for (const entry of PLATFORM_PRODUCT_CATALOG) {
    if (!entryMatchesProduct(code, name, entry)) continue;
    const label = String(entry.name || entry.key);
    if (label.length >= bestLen) {
      best = entry;
      bestLen = label.length;
    }
  }
  return best;
}

/**
 * The code a school licence row is stored under after dedupeAssignmentsByCatalog
 * (e.g. ABACUS_LEVEL1 -> ABACUS). Compare incoming codes with this, not the raw code (N-1).
 */
export function canonicalProductCode(code, name = '') {
  const normalized = normalizeProductCode(code);
  if (!normalized) return '';
  return normalizeProductCode(matchPlatformProduct(normalized, name)?.canonicalCode || normalized);
}

/** Product codes stored on a school admin, including assignment rows. */
export function collectSchoolProductCodes(entity) {
  const codes = [];
  for (const code of entity?.productCodes || []) codes.push(code);
  if (entity?.primaryProductCode) codes.push(entity.primaryProductCode);
  for (const row of entity?.productAssignments || []) {
    if (row?.productCode) codes.push(row.productCode);
  }
  return codes;
}

export function isEelProductCode(code, name = '') {
  const catalog = matchPlatformProduct(code, name);
  if (catalog?.key === 'eel') return true;
  const normalized = normalizeProductCode(code);
  return normalized === 'EEL' || normalized.startsWith('EEL_');
}

/**
 * OMR belongs to schools licensed for a product other than EEL.
 * Schools with no product codes stay eligible so older accounts are unchanged.
 */
export function schoolHasOmrAccess(productCodes) {
  const codes = [
    ...new Set((productCodes || []).map((code) => normalizeProductCode(code)).filter(Boolean)),
  ];
  if (!codes.length) return true;
  return codes.some((code) => !isEelProductCode(code));
}

export function catalogGroupKey(code, name = '') {
  const catalog = matchPlatformProduct(code, name);
  if (catalog) return `catalog:${catalog.key}`;
  const normalized = normalizeProductCode(code);
  if (normalized) return `code:${normalized}`;
  return `name:${String(name || '').trim().toLowerCase()}`;
}

function assignmentScore(row) {
  const code = normalizeProductCode(row?.productCode);
  const catalog = matchPlatformProduct(code, row?.productName);
  let score = 0;
  if (catalog) {
    if (code === normalizeProductCode(catalog.canonicalCode)) score += 1000;
    if (code.startsWith('IIT_')) score += 100;
  }
  if (row?.posterUrl) score += 10;
  score -= (Number(row?.sortOrder) || 0) * 0.01;
  return score;
}

export function mergeClassLicenses(a = [], b = []) {
  const merged = [...a];
  for (const lic of b) {
    const cn = String(lic?.classNumber || '').trim();
    if (!cn) continue;
    const existing = merged.find((row) => String(row.classNumber || '').trim() === cn);
    if (!existing) {
      merged.push(lic);
      continue;
    }
    const subjects = new Set([
      ...(Array.isArray(existing.subjects) ? existing.subjects : []),
      ...(Array.isArray(lic.subjects) ? lic.subjects : []),
    ]);
    if (subjects.size) existing.subjects = [...subjects];
    existing.maxStrength = Math.max(
      Number(existing.maxStrength) || 1,
      Number(lic.maxStrength) || 1,
    );
  }
  return merged;
}

/**
 * Collapse legacy short codes (RISERS, WINNERS) into one row per catalog program.
 * Merges class license slots when duplicate rows are combined.
 */
export function dedupeAssignmentsByCatalog(assignments) {
  const byCode = new Map();
  for (const row of assignments || []) {
    const code = normalizeProductCode(row?.productCode);
    if (!code) continue;
    const existing = byCode.get(code);
    if (!existing) {
      byCode.set(code, { ...row, productCode: code });
      continue;
    }
    byCode.set(code, {
      ...existing,
      classLicenses: mergeClassLicenses(existing.classLicenses, row.classLicenses),
    });
  }

  const grouped = new Map();
  for (const row of byCode.values()) {
    const catalog = matchPlatformProduct(row.productCode, row.productName);
    const key = catalog ? `catalog:${catalog.key}` : catalogGroupKey(row.productCode, row.productName);
    const canonicalCode = catalog?.canonicalCode || row.productCode;
    const prev = grouped.get(key);
    if (!prev) {
      grouped.set(key, { ...row, productCode: canonicalCode });
      continue;
    }
    const merged = {
      ...prev,
      productCode:
        assignmentScore({ ...row, productCode: canonicalCode }) >= assignmentScore(prev)
          ? canonicalCode
          : prev.productCode,
      classLicenses: mergeClassLicenses(prev.classLicenses, row.classLicenses),
    };
    grouped.set(
      key,
      assignmentScore(merged) >= assignmentScore(prev) ? merged : { ...prev, classLicenses: merged.classLicenses },
    );
  }

  return [...grouped.values()];
}

export function resolveCatalogDisplayName(code, name) {
  const catalog = matchPlatformProduct(code, name);
  if (catalog) return catalog.name;
  return String(name || code || '').trim();
}

/** True when two product codes refer to the same catalog program (WINNERS ↔ IIT_WINNERS). */
export function productCodesMatchCatalog(codeA, codeB, nameB = '', nameA = '') {
  const a = normalizeProductCode(codeA);
  const b = normalizeProductCode(codeB);
  if (!a || !b) return false;
  if (a === b) return true;
  const catalogA = matchPlatformProduct(a, nameA);
  const catalogB = matchPlatformProduct(b, nameB);
  if (catalogA && catalogB) return catalogA.key === catalogB.key;
  return false;
}
