import { getStudentProductAssignments, studentContentMatchesAssignments } from '../services/studentAssignments.js';
import { listPathTopicFolders } from '../services/pathTopicFolderService.js';
import { folderScopeClassLabels, folderNameMatchesSubjectKeys } from './licensedPathScope.js';
import { subjectGroupKey } from './resolveSubjectContentIds.js';
import { productCodesMatchCatalog } from './productCatalogMatch.js';

/**
 * Stored Content.board values that belong to the student's own programs. Students in a school with
 * several programs are saved with the school's first program as their board, so filtering on
 * student.board hid every other program's videos (N-2). Content.board holds the program code
 * (ABACUS_LEVEL1 for an ABACUS licence), hence the catalog match.
 */
export async function studentExclusiveContentBoards(student, classDoc, assignments) {
  const scope = assignments || await getStudentProductAssignments(student, classDoc);
  if (!scope.length) return { scope, boards: [] };
  const Content = (await import('../models/Content.js')).default;
  const stored = await Content.distinct('board', { isActive: true, isExclusive: true });
  return { scope, boards: boardsForStudentPrograms(stored, scope) };
}

export function boardsForStudentPrograms(storedBoards, scope) {
  return (storedBoards || []).filter((b) => b && scope.some((a) => productCodesMatchCatalog(a.productCode, b)));
}

/** Resolve Content Studio folder metadata before enforcing product/class/subject access. */
export function studentCanAccessContentRow(row, assignments, folders = []) {
  if (!row || row.isActive === false || !assignments.length) return false;
  if (!row.pathTopicFolderId) return studentContentMatchesAssignments(row, assignments);
  const byId = new Map(folders.map((f) => [String(f._id), f]));
  let folder = byId.get(String(row.pathTopicFolderId));
  if (!folder) return false;
  const chain = [];
  const seen = new Set();
  while (folder) {
    if (seen.has(String(folder._id))) return false;
    seen.add(String(folder._id));
    chain.push(folder);
    folder = byId.get(String(folder.parentFolderId));
  }
  const productCode = row.productCode || row.subject?.productCode || chain.find((f) => f.productCode)?.productCode;
  if (!productCode || chain.some((f) => f.productCode && !productCodesMatchCatalog(productCode, f.productCode))) return false;
  const classNumbers = [...new Set(folderScopeClassLabels([...chain].reverse()).map((label) => label.classNumber))];
  if (classNumbers.length > 1) return false;
  const classNumber = classNumbers[0] || row.classNumber || row.subject?.classNumber;
  return assignments.some((a) => productCodesMatchCatalog(a.productCode, productCode) &&
    a.classLicenses.some((slot) => {
      const classRow = { ...row, productCode, classNumber };
      if (!studentContentMatchesAssignments(classRow, [{ ...a, classLicenses: [{ ...slot, subjects: [] }] }])) return false;
      if (!slot.subjects.length) return true;
      if (studentContentMatchesAssignments(classRow, [{ ...a, classLicenses: [slot] }])) return true;
      const keys = new Set(slot.subjects.map(subjectGroupKey));
      return chain.some((f) => folderNameMatchesSubjectKeys(f.name, keys));
    }));
}

export async function filterContentForStudentAssignments(rows, student, classDoc, assignments) {
  const scope = assignments || await getStudentProductAssignments(student, classDoc);
  if (!scope.length || !rows.length) return [];
  const folders = rows.some((r) => r.pathTopicFolderId) ? await listPathTopicFolders() : [];
  return rows.filter((row) => studentCanAccessContentRow(row, scope, folders));
}
