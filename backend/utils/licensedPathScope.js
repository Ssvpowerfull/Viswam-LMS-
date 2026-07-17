import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';
import { classLicensedInAssignment } from '../services/productLicenseService.js';
import { normalizeClassNumberLabel, classLabelFromContent } from './studentClassContent.js';

/** Parse a class/level number from folder or UI labels (e.g. "Class 6", "Level 3"). */
export function parseClassNumberFromLabel(label) {
  const s = String(label || '').trim();
  if (!s) return null;
  const prefixed = s.match(/^(?:class|level|grade)\s*(\d+)/i);
  if (prefixed) return String(parseInt(prefixed[1], 10));
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  const embedded = s.match(/\b(?:class|level|grade)\s*(\d+)\b/i);
  if (embedded) return String(parseInt(embedded[1], 10));
  return null;
}

function assignmentMatchesProduct(assignment, productCode, productName) {
  if (!assignment) return false;
  return productCodesMatchCatalog(
    productCode,
    assignment.productCode,
    productName,
    assignment.productCode,
  );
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

  return rows.filter((folder) => {
    if (
      productCode &&
      !productCodesMatchCatalog(productCode, folder.productCode, productName, folder.name)
    ) {
      return false;
    }

    if (!licensed.size) return true;

    for (const node of folderChain(folder, folderById)) {
      const cn = parseClassNumberFromLabel(node.name);
      if (cn && !licensed.has(cn)) return false;
    }
    // Custom Super Admin folder trees may omit class/level labels — show when product is licensed.
    return true;
  });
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

  // Folder-linked or untagged rows: visible when the product is licensed.
  return true;
}
