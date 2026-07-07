import express from 'express';
import multer from 'multer';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { verifyDataOwnership } from '../middleware/auth.js';
import { injectSchoolAdminScope, addSchoolAdminIdToBody } from '../middleware/schoolAdminScope.js';
import {
  getStudents,
  createStudent,
  updateStudent,
  deleteStudent,
  resetStudentPassword,
  getTeachers,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  resetTeacherPassword,
  assignSubjects,
  assignClasses,
  assignTeacherProductAssignments,
  getStudentAnalytics,
  assignSubjectsToStudent,
  assignClassToStudent,
  assignSubjectsToClass,
  assignSubjectsToClassById,
  getClasses,
  getSubjects,
  createSubject,
  updateSubject,
  deleteSubject,
  uploadTeachersCsv,
  uploadStudentsCsv,
  generateStudents,
  bulkDownloadStudentCredentials,
  bulkResetTemporaryPassword,
  bulkDisableStudents,
  bulkEnableStudents,
  bulkDeleteGeneratedStudents,
  createClass,
  deleteClass,
  deleteAllClasses,
  promoteClasses,
} from '../controllers/adminController.js';
import {
  adminClassCapacityHandler,
  adminProductWorkspaceHandler,
} from '../controllers/productController.js';

const router = express.Router({ mergeParams: true });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.use(injectSchoolAdminScope);

router.get('/products/workspace', adminProductWorkspaceHandler);
router.get('/products/capacity', adminClassCapacityHandler);

router.get('/students', getStudents);
router.get('/students/analytics', getStudentAnalytics);
router.post('/students', addSchoolAdminIdToBody, createStudent);
router.put('/students/:id', verifyDataOwnership(User), updateStudent);
router.post('/students/:id/reset-password', verifyDataOwnership(User), resetStudentPassword);
router.delete('/students/:id', verifyDataOwnership(User), deleteStudent);
router.delete('/students/delete-all', async (req, res) => {
  try {
    const result = await User.deleteMany({ role: 'student', assignedAdmin: req.adminId });
    res.json({ success: true, deletedCount: result.deletedCount });
  } catch (error) {
    console.error('Delete all students (school scope):', error);
    res.status(500).json({ success: false, message: 'Failed to delete students' });
  }
});
router.post('/students/:studentId/assign-subjects', assignSubjectsToStudent);
router.post('/students/:studentId/assign-class', assignClassToStudent);
router.post('/students/upload', upload.single('file'), uploadStudentsCsv);
router.post('/students/generate', generateStudents);
router.post('/students/bulk/download-credentials', bulkDownloadStudentCredentials);
router.post('/students/bulk/reset-temporary-password', bulkResetTemporaryPassword);
router.post('/students/bulk/regenerate-password', bulkResetTemporaryPassword);
router.post('/students/bulk/disable', bulkDisableStudents);
router.post('/students/bulk/enable', bulkEnableStudents);
router.delete('/students/bulk/generated', bulkDeleteGeneratedStudents);

router.get('/classes', getClasses);
router.get('/subjects', getSubjects);
router.post('/subjects', createSubject);
router.put('/subjects/:id', updateSubject);
router.delete('/subjects/:id', deleteSubject);
router.post('/classes', createClass);
router.post('/classes/by-id/:classId/assign-subjects', assignSubjectsToClassById);
router.delete('/classes/delete-all', deleteAllClasses);
router.delete('/classes/:id', deleteClass);
router.post('/classes/promote', promoteClasses);
router.post('/classes/:classNumber/assign-subjects', assignSubjectsToClass);

router.get('/teachers', getTeachers);
router.post('/teachers', addSchoolAdminIdToBody, createTeacher);
router.post('/teachers/upload', upload.single('file'), uploadTeachersCsv);
router.put('/teachers/:id', verifyDataOwnership(Teacher), updateTeacher);
router.post('/teachers/:id/reset-password', verifyDataOwnership(Teacher), resetTeacherPassword);
router.delete('/teachers/:id', verifyDataOwnership(Teacher), deleteTeacher);
router.post('/teachers/:teacherId/assign-subjects', assignSubjects);
router.post('/teachers/:teacherId/assign-classes', assignClasses);
router.put('/teachers/:teacherId/product-assignments', assignTeacherProductAssignments);

export default router;
