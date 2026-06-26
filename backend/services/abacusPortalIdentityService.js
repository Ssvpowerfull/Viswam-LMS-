import AbacusTeacher from '../models/AbacusTeacher.js';
import AbacusStudent from '../models/AbacusStudent.js';
import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
import { normalizeAbacusLogin } from '../constants/abacusCatalog.js';
import { abacusLoginLookupFilter } from './abacusUsername.js';
import { getCatalogCategories, getSchoolByLmsAdminId } from './abacusService.js';
import {
  resolveStudentPortalProducts,
  resolveTeacherPortalProducts,
} from './userProductAccessService.js';

async function defaultAbacusLevel() {
  const cats = await getCatalogCategories();
  const first = cats[0];
  const level = first?.levels?.[0] || 'L1';
  return { category: first?.name || 'VM', level };
}

async function findLegacyAbacusTeacher(userId, role) {
  if (role === 'teacher') {
    return AbacusTeacher.findById(userId).lean();
  }
  if (role === 'student') {
    return AbacusStudent.findById(userId).lean();
  }
  return null;
}

export async function findAbacusByLmsUsername(username) {
  const lookup = abacusLoginLookupFilter(username);
  if (!lookup) return null;
  const active = { isActive: { $ne: false }, ...lookup };
  const teacher = await AbacusTeacher.findOne(active).lean();
  if (teacher) return { role: 'teacher', doc: teacher };
  const student = await AbacusStudent.findOne(active).lean();
  if (student) return { role: 'student', doc: student };
  return null;
}

export async function findAbacusInSchool(schoolId, username, role) {
  const lookup = abacusLoginLookupFilter(username);
  if (!lookup || !schoolId) return null;
  const Model = role === 'teacher' ? AbacusTeacher : AbacusStudent;
  return Model.findOne({ schoolId, isActive: { $ne: false }, ...lookup }).lean();
}

async function lmsAbacusCeilingFallback(lms, role) {
  const adminId = role === 'teacher' ? lms.adminId : lms.assignedAdmin;
  if (adminId) {
    const school = await getSchoolByLmsAdminId(adminId);
    if (school?.category && school?.level) {
      return { category: school.category, level: school.level };
    }
  }
  return defaultAbacusLevel();
}

/**
 * Resolve Abacus portal record for LMS JWT (teacher/student id).
 * @returns {Promise<{ doc: object; role: string; source: 'abacus' | 'lms' } | null>}
 */
export async function resolveAbacusPortalIdentity(userId, role) {
  const legacy = await findLegacyAbacusTeacher(userId, role);
  if (legacy) {
    return { doc: legacy, role, source: 'abacus' };
  }

  if (role === 'teacher') {
    const lms = await Teacher.findById(userId).lean();
    if (!lms || lms.isActive === false) return null;
    const access = await resolveTeacherPortalProducts(lms);
    if (!access.abacus) return null;

    let linked = await findAbacusByLmsUsername(lms.username || lms.email);
    if (!linked || linked.role !== 'teacher') {
      const school = await getSchoolByLmsAdminId(lms.adminId);
      const inSchool = await findAbacusInSchool(school?.id, lms.username || lms.email, 'teacher');
      if (inSchool) linked = { role: 'teacher', doc: inSchool };
    }
    if (linked?.role === 'teacher') {
      return { doc: linked.doc, role: 'teacher', source: 'abacus' };
    }

    const defaults = await lmsAbacusCeilingFallback(lms, 'teacher');
    return {
      doc: {
        _id: lms._id,
        fullName: lms.fullName,
        username: lms.username,
        email: normalizeAbacusLogin(lms.username || lms.email || ''),
        category: defaults.category,
        level: defaults.level,
        schoolId: null,
        isSchoolLogin: false,
        isActive: true,
        adminId: lms.adminId,
      },
      role: 'teacher',
      source: 'lms',
    };
  }

  if (role === 'student') {
    const lms = await User.findById(userId).lean();
    if (!lms || lms.role !== 'student' || lms.isActive === false) return null;
    const access = await resolveStudentPortalProducts(lms);
    if (!access.abacus) return null;

    let linked = await findAbacusByLmsUsername(lms.username || lms.email);
    if (!linked || linked.role !== 'student') {
      const school = await getSchoolByLmsAdminId(lms.assignedAdmin);
      const inSchool = await findAbacusInSchool(school?.id, lms.username || lms.email, 'student');
      if (inSchool) linked = { role: 'student', doc: inSchool };
    }
    if (linked?.role === 'student') {
      return { doc: linked.doc, role: 'student', source: 'abacus' };
    }

    const defaults = await lmsAbacusCeilingFallback(lms, 'student');
    return {
      doc: {
        _id: lms._id,
        fullName: lms.fullName,
        username: lms.username,
        email: normalizeAbacusLogin(lms.username || lms.email || ''),
        className: lms.classNumber ? String(lms.classNumber) : '',
        category: defaults.category,
        level: defaults.level,
        schoolId: null,
        teacherId: null,
        isActive: true,
        assignedAdmin: lms.assignedAdmin,
      },
      role: 'student',
      source: 'lms',
    };
  }

  return null;
}

/** Portal API user doc for LMS JWT or native Abacus id. */
export async function resolvePortalUserDoc(userId, role) {
  const id = String(userId || '').trim();
  if (!id || !['student', 'teacher'].includes(role)) return null;
  const identity = await resolveAbacusPortalIdentity(id, role);
  const doc = identity?.doc;
  if (!doc || doc.isActive === false) return null;
  return doc;
}

export async function loadLmsSchoolForPortal(identity) {
  const { doc, source } = identity;
  if (source === 'abacus' && doc.schoolId) {
    return { fromAbacusSchoolId: doc.schoolId };
  }
  const adminId = doc.adminId || doc.assignedAdmin;
  if (!adminId) return null;
  const admin = await User.findById(adminId).select('schoolName schoolCode').lean();
  if (!admin) return null;
  return {
    id: String(adminId),
    name: admin.schoolName || 'School',
    schoolCode: admin.schoolCode || '',
  };
}
