import User from '../models/User.js';
import School from '../models/School.js';
import { normalizeProductCode } from '../constants/products.js';
import { mergeOttRestrictions } from '../services/ottRestrictionService.js';
import { isOttContentVisibleNow } from './ottPublishSchedule.js';
import {
  normalizeClassNumberLabel,
  classLabelFromContent,
  resolveStudentClassNumber,
  contentMatchesStudentClass,
} from './studentClassContent.js';

function classLabelsMatch(a, b) {
  if (!a || !b) return false;
  return normalizeClassNumberLabel(a) === normalizeClassNumberLabel(b);
}

export async function resolveSchoolForStudent(student) {
  if (!student) return null;
  if (student.schoolId) {
    return School.findById(student.schoolId).lean();
  }
  const adminId = student.assignedAdmin?._id || student.assignedAdmin;
  if (!adminId) return null;
  const admin = await User.findById(adminId).select('schoolId').lean();
  if (!admin?.schoolId) return null;
  return School.findById(admin.schoolId).lean();
}

export async function getOttRestrictionsForStudent(student) {
  const school = await resolveSchoolForStudent(student);
  return mergeOttRestrictions(school);
}

/**
 * Build strict OTT visibility context for a student.
 */
export async function buildStudentOttContext(
  student,
  studentClassDoc,
  librarySubjectIds = [],
  contentSubjectIds = [],
) {
  const classNumber = resolveStudentClassNumber(student, studentClassDoc);
  const librarySet = new Set((librarySubjectIds || []).map((id) => String(id)));
  const contentSet = new Set(
    (contentSubjectIds.length ? contentSubjectIds : librarySubjectIds).map((id) => String(id)),
  );

  const allowedProductCodes = new Set();
  const addCode = (c) => {
    const n = normalizeProductCode(c);
    if (n) allowedProductCodes.add(n);
  };

  addCode(student?.licensedProductCode);
  addCode(studentClassDoc?.productCode);
  addCode(student?.assignedClass?.productCode);

  const school = await resolveSchoolForStudent(student);
  if (school?.productCodes?.length) {
    school.productCodes.forEach(addCode);
  }
  if (school?.primaryProductCode) addCode(school.primaryProductCode);

  const adminId = student?.assignedAdmin?._id || student?.assignedAdmin;
  if (adminId) {
    const admin = await User.findById(adminId)
      .select('productCodes primaryProductCode')
      .lean();
    admin?.productCodes?.forEach(addCode);
    addCode(admin?.primaryProductCode);
  }

  return {
    classNumber,
    librarySubjectIds: librarySet,
    contentSubjectIds: contentSet,
    allowedProductCodes,
    schoolId: school?._id ? String(school._id) : null,
  };
}

function collectHiddenSets(restrictions) {
  const access = restrictions?.contentAccess || {};
  const hiddenVideos = new Set((access.hiddenVideos || []).map(String));
  const hiddenClasses = new Set(
    (access.hiddenClasses || []).map((c) => normalizeClassNumberLabel(c)).filter(Boolean),
  );
  const hiddenSubjects = new Set((access.hiddenSubjects || []).map(String));

  for (const rule of restrictions?.rules || []) {
    if (rule.enabled === false) continue;
    (rule.hiddenVideoIds || []).forEach((id) => hiddenVideos.add(String(id)));
    (rule.hiddenClassNumbers || []).forEach((c) => {
      const n = normalizeClassNumberLabel(c);
      if (n) hiddenClasses.add(n);
    });
    (rule.hiddenSubjectIds || []).forEach((id) => hiddenSubjects.add(String(id)));
  }

  return { access, hiddenVideos, hiddenClasses, hiddenSubjects };
}

/** Super-admin school OTT hide/allow rules (teachers, students, admins). */
export function matchesSchoolContentAccess(content, restrictions) {
  const contentId = String(content._id || '');
  const classLabel = normalizeClassNumberLabel(classLabelFromContent(content));
  const subjectId = String(content.subject?._id || content.subject || '');
  const productCode = normalizeProductCode(content.productCode || content.subject?.productCode);

  const { access, hiddenVideos, hiddenClasses, hiddenSubjects } = collectHiddenSets(restrictions);

  if (hiddenVideos.has(contentId)) return false;
  if (classLabel && hiddenClasses.has(classLabel)) return false;
  if (subjectId && hiddenSubjects.has(subjectId)) return false;

  if (!access || access.mode === 'all') return true;

  if (access.mode === 'allowlist' || access.mode === 'restricted') {
    if (Array.isArray(access.videos) && access.videos.length > 0) {
      const allowed = access.videos.map(String);
      if (!allowed.includes(contentId)) return false;
    }

    if (Array.isArray(access.classes) && access.classes.length > 0) {
      const allowed = access.classes.map((c) => normalizeClassNumberLabel(c));
      if (!classLabel || !allowed.some((c) => classLabelsMatch(c, classLabel))) {
        return false;
      }
    }

    if (Array.isArray(access.subjects) && access.subjects.length > 0) {
      const allowed = new Set(access.subjects.map(String));
      const byId = subjectId && allowed.has(subjectId);
      const byProduct =
        productCode && [...allowed].some((s) => normalizeProductCode(s) === productCode);
      if (!byId && !byProduct) return false;
    }
  }

  return true;
}

/**
 * Strict OTT visibility: class + assigned subject + licensed product + school rules.
 */
export function studentCanAccessOttContent(content, ctx, restrictions) {
  if (!content || content.contentChannel !== 'ott' || content.isActive === false) {
    return false;
  }

  if (restrictions?.status === 'suspended') return false;

  if (!ctx?.classNumber) return false;

  const contentClass = normalizeClassNumberLabel(classLabelFromContent(content));
  if (!contentClass) return false;
  if (!classLabelsMatch(contentClass, ctx.classNumber)) return false;

  const subjectId = String(content.subject?._id || content.subject || '');
  if (!subjectId) return false;
  if (ctx.contentSubjectIds?.size > 0) {
    if (!ctx.contentSubjectIds.has(subjectId)) return false;
  } else if (!ctx.librarySubjectIds.has(subjectId)) {
    return false;
  }

  const contentProduct = normalizeProductCode(content.productCode || content.subject?.productCode);
  if (contentProduct && ctx.allowedProductCodes.size > 0) {
    if (!ctx.allowedProductCodes.has(contentProduct)) return false;
  }

  if (!matchesSchoolContentAccess(content, restrictions)) return false;

  if (!isOttContentVisibleNow(content)) return false;

  return true;
}

export function filterOttContentsForStudent(contents, ctx, restrictions) {
  if (!Array.isArray(contents)) return [];
  return contents.filter((doc) => studentCanAccessOttContent(doc, ctx, restrictions));
}

/** Shared strict class filter (curriculum / learning path lists). */
export function filterLearningContentsStrict(contents, studentClassNumber, librarySubjectIds) {
  if (!studentClassNumber) return [];
  return (contents || []).filter((doc) => {
    if (!contentMatchesStudentClass(doc, studentClassNumber, librarySubjectIds)) return false;
    const label = normalizeClassNumberLabel(classLabelFromContent(doc));
    if (!label) return false;
    return classLabelsMatch(label, studentClassNumber);
  });
}

export function visibilityLabelForContent(content) {
  const cls = normalizeClassNumberLabel(classLabelFromContent(content)) || '—';
  const product =
    content.subject?.name?.replace(/_\d+$/, '').replace(/_/g, ' ') ||
    content.productCode ||
    'Product';
  return {
    classNumber: cls,
    productName: product,
    rule: `Class ${cls} students with this product in their library only`,
  };
}
