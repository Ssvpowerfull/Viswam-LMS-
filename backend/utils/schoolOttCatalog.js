import { normalizeProductCode } from '../constants/products.js';
import { classLicensedInAssignment } from '../services/productLicenseService.js';
import { normalizeClassNumberLabel, classLabelFromContent } from './studentClassContent.js';
import { licensedSubjectsForClass } from './licensedCatalogSubjects.js';
import { extractPlainSubjectNameForContent } from './resolveSubjectContentIds.js';

/** Effective product license rows for a school (assignments or legacy productCodes). */
export function getSchoolProductAssignments(school) {
  if (!school) return [];
  const rows = Array.isArray(school.productAssignments) ? school.productAssignments : [];
  if (rows.length) return rows;

  const codes = new Set();
  for (const code of school.productCodes || []) {
    const n = normalizeProductCode(code);
    if (n) codes.add(n);
  }
  const primary = normalizeProductCode(school.primaryProductCode);
  if (primary) codes.add(primary);

  if (!codes.size) return [];

  const from = String(school.schoolDetails?.classesFrom || '1').trim() || '1';
  const to = String(school.schoolDetails?.classesTo || '12').trim() || '12';
  return [...codes].map((productCode) => ({
    productCode,
    classesFrom: from,
    classesTo: to,
    maxStrength: 30,
  }));
}

export function contentClassLabel(content) {
  return normalizeClassNumberLabel(classLabelFromContent(content) || content?.classNumber);
}

export function contentProductCode(content) {
  return normalizeProductCode(content?.productCode || content?.subject?.productCode);
}

export function contentSubjectPlainName(content) {
  return extractPlainSubjectNameForContent(
    content?.subject?.name || content?.subjectName || '',
  )
    .toLowerCase()
    .trim();
}

/** True when OTT content matches the school's licensed product + class (+ optional subjects). */
export function schoolLicensesOttContent(content, school) {
  if (!content || content.contentChannel !== 'ott' || content.isActive === false) {
    return false;
  }

  const assignments = getSchoolProductAssignments(school);
  if (!assignments.length) return false;

  const productCode = contentProductCode(content);
  if (!productCode) return false;

  const classLabel = contentClassLabel(content);
  if (!classLabel) return false;

  const assignment = assignments.find(
    (a) =>
      normalizeProductCode(a.productCode) === productCode &&
      classLicensedInAssignment(a, classLabel),
  );
  if (!assignment) return false;

  const allowedSubjects = licensedSubjectsForClass(assignments, productCode, classLabel);
  if (allowedSubjects?.length) {
    const subjectName = contentSubjectPlainName(content);
    const allowed = new Set(
      allowedSubjects.map((s) => extractPlainSubjectNameForContent(s).toLowerCase().trim()),
    );
    if (!subjectName || !allowed.has(subjectName)) return false;
  }

  return true;
}

export function filterOttContentsForSchoolLicense(contents, school) {
  if (!Array.isArray(contents)) return [];
  return contents.filter((row) => schoolLicensesOttContent(row, school));
}

/** Drop hide rules for videos/classes outside this school's licensed OTT catalog. */
export function pruneOttRestrictionsToLicensedCatalog(restrictions, licensedContents) {
  if (!restrictions || !Array.isArray(licensedContents)) return restrictions;

  const licensedIds = new Set(licensedContents.map((c) => String(c._id || c.id || '')));
  const licensedClasses = new Set(
    licensedContents.map((c) => contentClassLabel(c)).filter(Boolean),
  );

  const contentAccess = { ...(restrictions.contentAccess || {}) };
  contentAccess.hiddenVideos = (contentAccess.hiddenVideos || [])
    .map(String)
    .filter((id) => licensedIds.has(id));
  contentAccess.hiddenClasses = (contentAccess.hiddenClasses || [])
    .map((c) => normalizeClassNumberLabel(c))
    .filter((c) => c && licensedClasses.has(c));

  const rules = (restrictions.rules || []).map((rule) => ({
    ...rule,
    hiddenVideoIds: (rule.hiddenVideoIds || [])
      .map(String)
      .filter((id) => licensedIds.has(id)),
    hiddenClassNumbers: (rule.hiddenClassNumbers || [])
      .map((c) => normalizeClassNumberLabel(c))
      .filter((c) => c && licensedClasses.has(c)),
  }));

  return {
    ...restrictions,
    contentAccess,
    rules,
  };
}
