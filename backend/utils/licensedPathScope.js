import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';
import { classLicensedInAssignment } from '../services/productLicenseService.js';
import { normalizeClassNumberLabel, classLabelFromContent } from './studentClassContent.js';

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

/** True when folder ancestry matches licensed classes (unambiguous untagged folders allowed). */
export function folderChainMatchesLicensedClasses(chain, licensed) {
  if (!licensed?.size) return false;
  let sawAllowed = false;
  let sawDisallowed = false;
  for (const node of chain) {
    const cn = parseClassNumberFromLabel(node.name);
    if (!cn) continue;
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

  const folderById = new Map(rows.map((folder) => [String(folder._id), folder]));
  const allowed = new Set();

  for (const folder of rows) {
    if (
      productCode &&
      !productCodesMatchCatalog(productCode, folder.productCode, productName, folder.name)
    ) {
      continue;
    }
    if (!licensed.size) continue;
    const chain = folderChain(folder, folderById);
    if (folderChainMatchesLicensedClasses(chain, licensed)) {
      allowed.add(String(folder._id));
    }
  }

  const byParent = new Map();
  for (const folder of rows) {
    const parentId = folder.parentFolderId ? String(folder.parentFolderId) : '';
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(String(folder._id));
  }
  const queue = [...allowed];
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
