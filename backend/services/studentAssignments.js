import { normalizeProductCode } from '../constants/products.js';
import { classLicensedInAssignment, getProductAssignmentsForAdmin } from './productLicenseService.js';
import { normalizeTeacherProductAssignments, validateTeacherProductAssignments } from './teacherProductScope.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import { normalizeClassNumberLabel, resolveStudentClassNumber, classLabelFromContent } from '../utils/studentClassContent.js';
import { subjectGroupKey } from '../utils/resolveSubjectContentIds.js';

/** Explicit student assignments, or only the product selected at legacy enrollment. */
export function studentAssignmentRows(student, classDoc) {
  if (Array.isArray(student?.studentProductAssignments)) {
    return normalizeTeacherProductAssignments(student.studentProductAssignments);
  }
  const productCode = normalizeProductCode(student?.licensedProductCode);
  const classNumber = resolveStudentClassNumber(student, classDoc);
  return productCode && classNumber
    ? [{ productCode, classLicenses: [{ classNumber, subjects: [] }] }]
    : [];
}

/** Intersect every student slot with the current school license, including subjects. */
export function intersectStudentAssignments(rows, schoolAssignments) {
  return rows.flatMap((row) => {
    const school = schoolAssignments.find((a) => productCodesMatchCatalog(a.productCode, row.productCode));
    if (!school) return [];
    const classLicenses = row.classLicenses.flatMap((slot) => {
      if (!classLicensedInAssignment(school, slot.classNumber)) return [];
      const schoolSlot = school.classLicenses?.find((s) =>
        normalizeClassNumberLabel(s.classNumber) === normalizeClassNumberLabel(slot.classNumber));
      const allowed = schoolSlot?.subjects || [];
      const subjects = allowed.length
        ? (slot.subjects.length ? slot.subjects.filter((s) => allowed.some((a) => subjectGroupKey(a) === subjectGroupKey(s))) : [...allowed])
        : slot.subjects;
      if (allowed.length && !subjects.length) return [];
      return [{ classNumber: slot.classNumber, subjects }];
    });
    return classLicenses.length ? [{ productCode: school.productCode, classLicenses }] : [];
  });
}

/** True when the student is licensed for this catalog product. An empty exam product is legacy and stays open. */
export function studentHasProductAccess(assignments, productCode) {
  const want = normalizeProductCode(productCode);
  if (!want) return true;
  return (assignments || []).some((row) => productCodesMatchCatalog(row.productCode, want));
}

export async function getStudentProductAssignments(student, classDoc) {
  const adminId = student?.assignedAdmin?._id || student?.assignedAdmin;
  if (!adminId) return [];
  return intersectStudentAssignments(studentAssignmentRows(student, classDoc), await getProductAssignmentsForAdmin(adminId));
}

export async function validateStudentProductAssignments(adminId, raw) {
  const invalid = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!Array.isArray(raw)) invalid('Product assignments must be an array.');
  if (!raw.length) return [];
  if (raw.some((r) => !r?.productCode || !Array.isArray(r.classLicenses) || !r.classLicenses.length ||
    r.classLicenses.some((s) => !s?.classNumber || !Array.isArray(s.subjects) || s.subjects.some((v) => typeof v !== 'string')))) {
    invalid('Each product needs a class/level and a subjects/categories list.');
  }
  const rows = normalizeTeacherProductAssignments(raw);
  if (rows.length !== raw.length) invalid('Invalid student product assignment.');
  const school = await getProductAssignmentsForAdmin(adminId);
  const seen = new Set();
  for (const row of rows) {
    row.productCode = school.find((a) => productCodesMatchCatalog(a.productCode, row.productCode))?.productCode || row.productCode;
    if (seen.has(row.productCode)) invalid('Select each product only once.');
    seen.add(row.productCode);
    if (new Set(row.classLicenses.map((s) => s.classNumber)).size !== row.classLicenses.length) invalid('Select each class/level only once per product.');
    for (const slot of row.classLicenses) {
      const allowed = school.find((a) => a.productCode === row.productCode)?.classLicenses?.find((s) =>
        normalizeClassNumberLabel(s.classNumber) === slot.classNumber)?.subjects;
      if (allowed?.length && !slot.subjects.length) invalid('Select at least one subject/category for each enabled class/level.');
    }
  }
  try { await validateTeacherProductAssignments(adminId, rows); }
  catch (error) { invalid(error.message); }
  return rows;
}

/** Fail closed for content without a product or class; folder content is checked separately. */
export function studentContentMatchesAssignments(row, assignments) {
  const code = normalizeProductCode(row?.productCode || row?.subject?.productCode);
  const classNumber = normalizeClassNumberLabel(row?.classNumber || row?.subject?.classNumber || classLabelFromContent(row));
  if (!code || !classNumber) return false;
  const subject = subjectGroupKey(row?.subject?.name || row?.subjectName || row?.category || '');
  return assignments.some((a) => productCodesMatchCatalog(a.productCode, code) &&
    a.classLicenses.some((s) => normalizeClassNumberLabel(s.classNumber) === classNumber &&
      (!s.subjects.length || (subject && s.subjects.some((n) => subjectGroupKey(n) === subject)))));
}
