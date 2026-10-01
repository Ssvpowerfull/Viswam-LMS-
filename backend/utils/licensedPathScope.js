import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';
import { classLicensedInAssignment } from '../services/productLicenseService.js';
import { normalizeClassNumberLabel, classLabelFromContent } from './studentClassContent.js';
import {
  extractPlainSubjectNameForContent,
  subjectGroupKey,
} from './resolveSubjectContentIds.js';

/** Parse a class/level number from folder or UI labels (e.g. "Class 6", "CLASS: 6", "Class-6"). */
export function parseClassNumberFromLabel(label) {
  const s = String(label || '').trim();
  if (!s) return null;
  if (/^(?:chapter|ch|period|session|term|unit|lesson|part|module|topic|microschedule)\b/i.test(s)) {
    return null;
  }
  const prefixed = s.match(/^(?:class|level|grade|std|standard)\s*[:\-]?\s*(\d+)/i);
  if (prefixed) return String(parseInt(prefixed[1], 10));
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  const embedded = s.match(/\b(?:class|level|grade|std|standard)\s*[:\-]?\s*(\d+)\b/i);
  if (embedded) return String(parseInt(embedded[1], 10));
  const hyphenated = s.match(/\b(?:class|level|grade|std|standard)-(\d+)\b/i);
  if (hyphenated) return String(parseInt(hyphenated[1], 10));
  const subjectLike = s.match(/^[A-Za-z][A-Za-z0-9\s]*[_-](\d+)$/);
  if (subjectLike) return String(parseInt(subjectLike[1], 10));
  return null;
}

/** Explicit program levels take precedence over school-grade labels below them. */
export function folderScopeClassLabels(chain) {
  const labels = chain.flatMap((node, index) => {
    const classNumber = parseClassNumberFromLabel(node.name);
    if (!classNumber) return [];
    const isLevel = /^level\s*[:\-]?\s*\d+/i.test(String(node.name || '').trim());
    return [{ index, classNumber, isLevel }];
  });
  const levels = labels.filter((label) => label.isLevel);
  return labels[0]?.isLevel ? levels : labels;
}

/** True when folder ancestry matches licensed classes (unambiguous untagged folders allowed). */
export function folderChainMatchesLicensedClasses(chain, licensed) {
  if (!licensed?.size) return false;
  let sawAllowed = false;
  let sawDisallowed = false;
  for (const { classNumber: cn } of folderScopeClassLabels(chain)) {
    if (licensed.has(cn)) sawAllowed = true;
    else sawDisallowed = true;
  }
  if (sawDisallowed) return false;
  if (sawAllowed) return true;
  return licensed.size === 1;
}

function assignmentMatchesProduct(assignment, productCode, productName) {
  if (!assignment) return false;
  return productCodesMatchCatalog(productCode, assignment.productCode, undefined, productName);
}

/** Licensed class numbers for one product from school/teacher assignment rows. */
export function licensedClassNumbersForProduct(assignments, productCode, productName, options = {}) {
  const set = new Set();
  const restrictClass = options.classNumber
    ? normalizeClassNumberLabel(options.classNumber)
    : '';

  for (const assignment of assignments || []) {
    if (!assignmentMatchesProduct(assignment, productCode, productName)) continue;

    if (Array.isArray(assignment.classLicenses) && assignment.classLicenses.length) {
      for (const slot of assignment.classLicenses) {
        const cn = normalizeClassNumberLabel(slot.classNumber);
        if (cn) set.add(cn);
      }
      continue;
    }

    const from = parseInt(String(assignment.classesFrom ?? ''), 10);
    const to = parseInt(String(assignment.classesTo ?? ''), 10);
    if (Number.isFinite(from) && Number.isFinite(to)) {
      for (let n = Math.min(from, to); n <= Math.max(from, to); n += 1) {
        set.add(String(n));
      }
    }
  }

  if (restrictClass) {
    return set.has(restrictClass) ? new Set([restrictClass]) : new Set();
  }
  return set;
}

function folderChain(folder, folderById) {
  const chain = [];
  let current = folder;
  const seen = new Set();
  while (current) {
    const id = String(current._id || '');
    if (seen.has(id)) break;
    seen.add(id);
    chain.unshift(current);
    const parentId = current.parentFolderId ? String(current.parentFolderId) : '';
    current = parentId ? folderById.get(parentId) : null;
  }
  return chain;
}

/**
 * Licensed subject keys per class for one product.
 * Map value is a Set of subject group keys, or null when the class is unrestricted
 * (no subjects list on the license slot = every subject).
 */
export function licensedSubjectKeysByClass(assignments, productCode, productName) {
  const map = new Map();
  for (const assignment of assignments || []) {
    if (!assignmentMatchesProduct(assignment, productCode, productName)) continue;

    if (Array.isArray(assignment.classLicenses) && assignment.classLicenses.length) {
      for (const slot of assignment.classLicenses) {
        const cn = normalizeClassNumberLabel(slot.classNumber);
        if (!cn) continue;
        const names = (Array.isArray(slot.subjects) ? slot.subjects : [])
          .map((s) => String(s || '').trim())
          .filter(Boolean);
        if (!names.length) {
          map.set(cn, null);
          continue;
        }
        if (map.has(cn) && map.get(cn) === null) continue; // unrestricted wins
        const keys = map.get(cn) || new Set();
        for (const name of names) {
          const key = subjectGroupKey(name);
          if (key) keys.add(key);
        }
        map.set(cn, keys);
      }
      continue;
    }

    // Range-based assignment has no per-class subjects — unrestricted.
    const from = parseInt(String(assignment.classesFrom ?? ''), 10);
    const to = parseInt(String(assignment.classesTo ?? ''), 10);
    if (Number.isFinite(from) && Number.isFinite(to)) {
      for (let n = Math.min(from, to); n <= Math.max(from, to); n += 1) {
        map.set(String(n), null);
      }
    }
  }
  return map;
}

/** Loose match between a manually-typed folder name and licensed subject group keys. */
export function folderNameMatchesSubjectKeys(name, keys) {
  const plain = extractPlainSubjectNameForContent(name).toLowerCase().trim();
  if (!plain || !keys?.size) return false;
  const wholeKey = subjectGroupKey(name);
  if (keys.has(wholeKey)) return true;
  // Name resolves to a *different* known subject family (e.g. "Social Science"
  // when only "Science" is licensed) — reject firmly.
  if (wholeKey !== plain) return false;
  // Unrecognized compound names ("Physics Part 1", "Maths-6") — token scan.
  for (const token of plain.split(/[^a-z0-9]+/)) {
    if (token && keys.has(subjectGroupKey(token))) return true;
  }
  return false;
}

/** First chain node whose class label is licensed (subject folders live below it). */
function licensedClassPositionInChain(chain, licensed) {
  for (const { index, classNumber } of folderScopeClassLabels(chain)) {
    if (licensed.has(classNumber)) return { index, classNumber };
  }
  return null;
}

/** Keep folders whose class labels fall within licensed classes for the product. */
export function filterPathTopicFoldersForAssignments(
  folders,
  assignments,
  productCode,
  productName,
  options = {},
) {
  const rows = Array.isArray(folders) ? folders : [];
  if (!rows.length) return [];
  if (!assignments?.length) return [];

  const licensed = licensedClassNumbersForProduct(
    assignments,
    productCode,
    productName,
    options,
  );
  const subjectKeysByClass = licensedSubjectKeysByClass(assignments, productCode, productName);

  const folderById = new Map(rows.map((folder) => [String(folder._id), folder]));

  // Class-matched folders (per product), evaluated once and reused by both passes.
  const classMatched = [];
  for (const folder of rows) {
    if (
      productCode &&
      !productCodesMatchCatalog(productCode, folder.productCode, productName, folder.name)
    ) {
      continue;
    }
    if (!licensed.size) continue;
    const chain = folderChain(folder, folderById);
    if (!folderChainMatchesLicensedClasses(chain, licensed)) continue;
    const pos = licensedClassPositionInChain(chain, licensed);
    const classNumber = pos?.classNumber ?? (licensed.size === 1 ? [...licensed][0] : '');
    classMatched.push({ folder, chain, pos, classNumber });
  }

  // Seed pass — when the class license restricts subjects, only branches that
  // reach a folder named after a licensed subject are seeded.
  const seeds = new Set();
  const restrictedClasses = new Set();
  const subjectSeededClasses = new Set();

  for (const entry of classMatched) {
    const keys = entry.classNumber ? subjectKeysByClass.get(entry.classNumber) : null;
    if (!keys || !keys.size) {
      seeds.add(String(entry.folder._id));
      continue;
    }
    restrictedClasses.add(entry.classNumber);
    const nodesBelowClass = entry.pos ? entry.chain.slice(entry.pos.index + 1) : entry.chain;
    if (nodesBelowClass.some((node) => folderNameMatchesSubjectKeys(node.name, keys))) {
      seeds.add(String(entry.folder._id));
      subjectSeededClasses.add(entry.classNumber);
    }
  }

  // Graceful fallback — if a restricted class has no folder matching any licensed
  // subject name (naming mismatch), show the whole class rather than nothing.
  const fallbackClasses = new Set(
    [...restrictedClasses].filter((cn) => !subjectSeededClasses.has(cn)),
  );
  if (fallbackClasses.size && !options.strictSubjects) {
    for (const entry of classMatched) {
      if (entry.classNumber && fallbackClasses.has(entry.classNumber)) {
        seeds.add(String(entry.folder._id));
      }
    }
  }

  const allowed = new Set(seeds);

  // Ancestors — keep the class folder / wrappers needed to navigate to a seed.
  for (const id of seeds) {
    let current = folderById.get(id);
    while (current) {
      const parentId = current.parentFolderId ? String(current.parentFolderId) : '';
      if (!parentId || allowed.has(parentId)) break;
      allowed.add(parentId);
      current = folderById.get(parentId);
    }
  }

  // Descendants of seeds (not of structural ancestors).
  const byParent = new Map();
  for (const folder of rows) {
    const parentId = folder.parentFolderId ? String(folder.parentFolderId) : '';
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(String(folder._id));
  }
  const queue = [...seeds];
  while (queue.length) {
    const parentId = queue.shift();
    if (!parentId) continue;
    for (const childId of byParent.get(parentId) || []) {
      if (allowed.has(childId)) continue;
      allowed.add(childId);
      queue.push(childId);
    }
  }

  return rows.filter((folder) => allowed.has(String(folder._id)));
}

export function rowClassNumberFromContent(row) {
  return normalizeClassNumberLabel(
    row?.classNumber || row?.subject?.classNumber || classLabelFromContent(row),
  );
}

/** Whether a learning-path row is visible for licensed assignments (product + class). */
export function rowMatchesLicensedAssignments(row, assignments, options = {}) {
  if (!assignments?.length) return false;

  const rowCode = normalizeProductCode(row?.productCode || row?.subject?.productCode);
  const rowName = typeof row?.subject === 'object' ? row.subject?.name || '' : '';
  const rowClass = rowClassNumberFromContent(row);
  const restrictClass = options.classNumber
    ? normalizeClassNumberLabel(options.classNumber)
    : '';

  const relevant = rowCode
    ? assignments.filter((a) => productCodesMatchCatalog(a.productCode, rowCode, rowName))
    : assignments;
  if (!relevant.length) return false;

  if (restrictClass && rowClass && rowClass !== restrictClass) return false;

  if (rowClass) {
    return relevant.some((a) => classLicensedInAssignment(a, rowClass));
  }

  // Untagged rows are product-wide (Super Admin folder content) — keep them when
  // the product is licensed. Folder-level class filtering happens client-side.
  return true;
}
