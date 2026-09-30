import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import { getProductAssignmentsForAdmin } from './productLicenseService.js';
import { getTeacherProductAssignments } from './teacherProductScope.js';
import { getStudentProductAssignments } from './studentAssignments.js';
import { listPathTopicFolders } from './pathTopicFolderService.js';
import {
  filterPathTopicFoldersForAssignments,
  licensedClassNumbersForProduct,
} from '../utils/licensedPathScope.js';
import { normalizeClassNumberLabel, resolveStudentClassNumber } from '../utils/studentClassContent.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';

async function resolveStudentClassDoc(student) {
  if (student.assignedClass) {
    if (typeof student.assignedClass === 'object' && student.assignedClass._id) {
      return student.assignedClass;
    }
    return Class.findById(student.assignedClass).select('classNumber').lean();
  }
  const aid = student.assignedAdmin?._id || student.assignedAdmin;
  if (student.classNumber && student.classNumber !== 'Unassigned' && aid) {
    return Class.findOne({
      classNumber: student.classNumber,
      assignedAdmin: aid,
      isActive: true,
    })
      .select('classNumber')
      .lean();
  }
  return null;
}

function filterFoldersForVisibleProducts(allFolders, assignments, productCode, options = {}) {
  const code = productCode ? String(productCode).trim() : '';
  if (code) {
    return filterPathTopicFoldersForAssignments(allFolders, assignments, code, undefined, options);
  }

  const visibleCodes = [
    ...new Set(
      (assignments || [])
        .map((row) => String(row.productCode || '').trim())
        .filter(Boolean),
    ),
  ];

  const kept = new Map();
  for (const product of visibleCodes) {
    for (const folder of filterPathTopicFoldersForAssignments(
      allFolders,
      assignments,
      product,
      undefined,
      options,
    )) {
      kept.set(String(folder._id), folder);
    }
  }
  return [...kept.values()];
}

export async function listLicensedPathTopicFoldersForAdmin(adminId, productCode) {
  if (!adminId) return [];
  const assignments = await getProductAssignmentsForAdmin(adminId);
  if (!assignments.length) return [];
  const all = await listPathTopicFolders(productCode);
  return filterFoldersForVisibleProducts(all, assignments, productCode);
}

export async function listLicensedPathTopicFoldersForTeacher(teacherId, productCode) {
  if (!teacherId) return [];
  const teacher = await Teacher.findById(teacherId)
    .select('adminId productAssignments assignedClassIds')
    .lean();
  if (!teacher?.adminId) return [];

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: true });
  if (!teacherAssignments.length) return [];

  const all = await listPathTopicFolders(productCode);
  return filterFoldersForVisibleProducts(all, teacherAssignments, productCode);
}

export async function listLicensedPathTopicFoldersForStudent(userId, productCode) {
  if (!userId) return [];

  const student = await User.findById(userId)
    .populate('assignedAdmin', '_id')
    .populate('assignedClass', 'classNumber')
    .lean();
  if (!student || student.role !== 'student') return [];

  const adminId = student.assignedAdmin?._id || student.assignedAdmin;
  if (!adminId) return [];

  const studentClassDoc = await resolveStudentClassDoc(student);
  const assignments = await getStudentProductAssignments(student, studentClassDoc);
  if (!assignments.length) return [];

  // Match the teacher dashboard: if no folder is named after the assigned
  // subject, still show the student's class folders.
  const all = await listPathTopicFolders(productCode);
  return filterFoldersForVisibleProducts(all, assignments, productCode);
}

export async function listLicensedPathTopicFoldersForRequest(req, productCode) {
  const role = req.user?.role;
  const code = productCode ? String(productCode).trim() : undefined;

  if (role === 'admin') {
    return listLicensedPathTopicFoldersForAdmin(req.adminId || req.userId, code);
  }
  if (role === 'teacher') {
    return listLicensedPathTopicFoldersForTeacher(req.teacherId || req.userId, code);
  }
  if (role === 'student') {
    return listLicensedPathTopicFoldersForStudent(req.userId, code);
  }

  return listPathTopicFolders(code);
}

/** @deprecated Internal helper — exported for tests */
export { licensedClassNumbersForProduct, productCodesMatchCatalog, normalizeClassNumberLabel };
