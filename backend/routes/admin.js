import {
  createAdminOttQuotaResetRequestHandler,
  getAdminOttQuotaResetRequestHandler,
} from '../controllers/ottQuotaResetRequestController.js';
import express from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Video from '../models/Video.js';
import Assessment from '../models/Assessment.js';
import Exam from '../models/Exam.js';
import Question from '../models/Question.js';
import Content from '../models/Content.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
  getActiveCatalogSubjectIds,
} from '../utils/activeCatalog.js';
import TeacherWorkDiary from '../models/TeacherWorkDiary.js';
import RiskAnalysisReport from '../models/RiskAnalysisReport.js';
import {
  verifyToken,
  verifyAdmin,
  extractAdminId,
  authorizeRoles,
  verifyDataOwnership,
  addAdminIdToBody
} from '../middleware/auth.js';
import { noStoreJson } from '../middleware/noCache.js';
import { requireSchoolOmrAccess } from '../middleware/omrSchoolAccess.js';
import { listLicensedPathTopicFoldersHandler } from '../controllers/pathTopicFolderController.js';
import {
  listAdminOmrAssessments,
  listAdminOmrResults,
  getAdminOmrLeaderboard,
  getAdminOmrSchoolSummary,
  listAdminOmrTestReports,
  getAdminOmrTestReport,
} from '../controllers/omrController.js';
import { cleanCsvCell } from '../utils/csv-encoding.js';
import { spreadsheetBufferToCsv } from '../utils/spreadsheet-to-csv.js';
import { adminOttAnalyticsHandler } from './ott.js';
import {
  getAdminOttUsageHandler,
  getAdminSchoolUsersOttUsageHandler,
} from '../controllers/ottUsageController.js';
import { adminProductRouter } from './products.js';
import {
  getAdminDashboardStats,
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
  getTeacherDashboardStats,
  getVideos,
  getAssessments,
  getAnalytics,
  getClasses,
  getSubjects,
  createSubject,
  updateSubject,
  deleteSubject,
  uploadTeachersCsv,
  uploadStudentsCsv,
  createClass,
  deleteClass,
  deleteAllClasses,
  promoteClasses,
} from '../controllers/adminController.js';
import {
  getViewableExams,
  getExamDetails,
  getStudentExamResults,
  getExamPerformanceAnalytics
} from '../controllers/adminExamViewController.js';
import { getAdminCalendarEvents } from '../controllers/calendarController.js';
import {
  listAdminChannelContentHandler,
  getAdminOwnOttRestrictionsHandler,
  getAdminOttQuotaHandler,
} from '../controllers/curriculumHubController.js';
import { getProductCurriculumHandler } from '../controllers/productController.js';
import {
  listPeriods,
  searchPeriodContentOptions,
  createPeriod,
  updatePeriod,
  deletePeriod,
  setPeriodContents,
} from '../controllers/periodController.js';
import {
  adminTogglePeriodContentProgress,
  adminMarkPeriodComplete,
  adminRestudyPeriod,
} from '../controllers/productPeriodController.js';
import {
  requestAdminOttStreamHandler,
  confirmAdminOttStreamStartHandler,
} from '../controllers/ottStreamController.js';

const router = express.Router();

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
});

// Apply authentication middleware to all routes
router.use(verifyToken);
router.use(verifyAdmin);
router.use(extractAdminId);

router.use('/products', adminProductRouter);
adminProductRouter.get('/:code/curriculum', getProductCurriculumHandler);

// Learning paths — only videos assigned to this school's classes/subjects (read-only)
router.get('/learning-paths/content', async (req, res) => {
  try {
    const adminId = req.adminId;
    const syncRequested = req.query.sync === '1' || req.query.sync === 'true';

    if (syncRequested) {
      const { getProductAssignmentsForAdmin } = await import(
        '../services/productLicenseService.js'
      );
      const assignments = await getProductAssignmentsForAdmin(adminId);
      if (assignments.length > 0) {
        const admin = await User.findById(adminId).select('schoolId schoolName board').lean();
        let school = null;
        if (admin?.schoolId) {
          const School = (await import('../models/School.js')).default;
          school = await School.findById(admin.schoolId).lean();
        }
        const { provisionClassesForSchoolAdmin } = await import(
          '../services/schoolClassProvisioning.js'
        );
        const { syncLicensedCatalogSubjectsToAdminClasses } = await import(
          '../utils/licensedCatalogSubjects.js'
        );
        await provisionClassesForSchoolAdmin(adminId, school || admin, assignments);
        await syncLicensedCatalogSubjectsToAdminClasses(adminId, assignments);
      }
    }

    const { loadAdminAssignedLearningPathContents } = await import(
      '../utils/adminLearningPathContent.js'
    );
    const subjectQ = req.query.subject;
    const subjectIdFilter =
      subjectQ && subjectQ !== 'all' && mongoose.Types.ObjectId.isValid(String(subjectQ))
        ? String(subjectQ)
        : null;

    const data = await loadAdminAssignedLearningPathContents(adminId, {
      subjectIdFilter,
      skipClassSync: !syncRequested,
    });
    res.json({ success: true, data });
  } catch (error) {
    console.error('admin learning-paths/content:', error);
    res.status(500).json({ success: false, message: 'Failed to load learning paths' });
  }
});

router.get('/path-topic-folders', noStoreJson, listLicensedPathTopicFoldersHandler);

router.get('/curriculum/channel-content', noStoreJson, listAdminChannelContentHandler);

// Periods — school admin: read-only; writes are super-admin school workspace only
const blockSchoolAdminPeriodWrites = (req, res, next) => {
  if (req.user?.role === 'super-admin') return next();
  return res.status(403).json({
    success: false,
    message: 'Only platform administrators can create or edit periods. You can view them here.',
  });
};

router.get('/periods', listPeriods);
router.get('/periods/content-options', searchPeriodContentOptions);
router.put('/periods/:id/progress', adminTogglePeriodContentProgress);
router.post('/periods/:id/mark-complete', adminMarkPeriodComplete);
router.post('/periods/:id/restudy', adminRestudyPeriod);
router.post('/periods', blockSchoolAdminPeriodWrites, createPeriod);
router.put('/periods/:id', blockSchoolAdminPeriodWrites, updatePeriod);
router.delete('/periods/:id', blockSchoolAdminPeriodWrites, deletePeriod);
router.put('/periods/:id/contents', blockSchoolAdminPeriodWrites, setPeriodContents);

// Dashboard Routes
router.get('/dashboard/stats', getAdminDashboardStats);
router.get('/analytics', getAnalytics);
router.use('/ott', noStoreJson);
router.get('/ott/analytics', adminOttAnalyticsHandler);
router.get('/ott/restrictions', getAdminOwnOttRestrictionsHandler);
router.get('/ott/quota', getAdminOttQuotaHandler);
router.get('/ott/usage', getAdminOttUsageHandler);
router.get('/ott/usage/users', getAdminSchoolUsersOttUsageHandler);
router.get('/ott/downloads', async (req, res) => {
  try {
    const { listAdminDownloads } = await import('../services/ottDownloadService.js');
    const adminId = req.adminId || req.userId;
    const rows = await listAdminDownloads(adminId);
    res.json({
      success: true,
      data: rows.map((r) => ({ ...r, contentId: String(r.contentId) })),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load downloads' });
  }
});
router.post('/ott/stream/request', requestAdminOttStreamHandler);
router.post('/ott/stream/refresh', requestAdminOttStreamHandler);
router.post('/ott/stream/start', confirmAdminOttStreamStartHandler);
router.get('/ott/progress', async (req, res) => {
  try {
    const { getProgressMap } = await import('../services/ottService.js');
    const userId = req.adminId || req.userId;
    const data = await getProgressMap(userId);
    res.json({ success: true, data });
  } catch (err) {
    console.error('Admin OTT progress get:', err);
    res.status(500).json({ success: false, message: 'Failed to load watch progress' });
  }
});
router.post('/ott/progress', async (req, res) => {
  try {
    const { upsertWatchProgress } = await import('../services/ottService.js');
    const userId = req.adminId || req.userId;
    const result = await upsertWatchProgress(userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('Admin OTT progress save:', err);
    res.status(400).json({ success: false, message: err.message || 'Failed to save progress' });
  }
});
router.get('/ott/continue-watching', async (req, res) => {
  try {
    const { getContinueWatching } = await import('../services/ottService.js');
    const userId = req.adminId || req.userId;
    const ids = await getContinueWatching(userId);
    res.json({ success: true, data: ids });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load continue watching' });
  }
});

// OTT quota-reset requests (the apps' "request more quota"); handlers existed but were never routed.
router.get('/ott/quota-reset-request', getAdminOttQuotaResetRequestHandler);
router.post('/ott/quota-reset-request', createAdminOttQuotaResetRequestHandler);
router.post('/ott/downloads/request', async (req, res) => {
  try {
    const { requestAdminDownload } = await import('../services/ottDownloadService.js');
    const adminId = req.adminId || req.userId;
    const { contentId } = req.body;
    const data = await requestAdminDownload(adminId, contentId);
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      data: err.data,
    });
  }
});
router.post('/ott/downloads/confirm', async (req, res) => {
  try {
    const { confirmAdminDownload, getQuotaStatusForAdmin } = await import(
      '../services/ottDownloadService.js'
    );
    const adminId = req.adminId || req.userId;
    const { contentId, bytes } = req.body;
    const result = await confirmAdminDownload(adminId, contentId, bytes);
    const quota = await getQuotaStatusForAdmin(adminId);
    res.json({ success: true, data: { ...result, quota } });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      data: err.data,
    });
  }
});
router.get('/ott/downloads/serve/:contentId', async (req, res) => {
  try {
    const { serveAdminOttDownload } = await import('../services/ottDownloadServeService.js');
    const adminId = req.adminId || req.userId;
    await serveAdminOttDownload(adminId, req.params.contentId, res);
  } catch (err) {
    if (res.headersSent) return;
    const status = err.status || 500;
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to download video',
      code: err.code,
    });
  }
});
router.get('/ott/desktop-app', async (req, res) => {
  const { getDesktopAppDownloadHandler } = await import('../controllers/teacherOttController.js');
  return getDesktopAppDownloadHandler(req, res);
});
router.get('/risk-summary', async (_req, res) => {
  res.json({ success: true, students: [] });
});

// Teacher Dashboard Routes
router.get('/teacher/dashboard', getTeacherDashboardStats);

// Student Management Routes
router.get('/students', getStudents);
router.get('/students/analytics', getStudentAnalytics);
router.post('/students', addAdminIdToBody, createStudent);
router.put('/students/:id', verifyDataOwnership(User), updateStudent);
router.post('/students/:id/reset-password', verifyDataOwnership(User), resetStudentPassword);
router.delete('/students/:id', verifyDataOwnership(User), deleteStudent);
router.post('/students/:studentId/assign-subjects', assignSubjectsToStudent);
router.post('/students/:studentId/assign-class', assignClassToStudent);

// Class Management Routes
router.get('/classes', getClasses);
router.get('/subjects', getSubjects);
router.post('/subjects', createSubject);
router.put('/subjects/:id', updateSubject);
router.delete('/subjects/:id', deleteSubject);
router.post('/classes', createClass);
router.post('/classes/by-id/:classId/assign-subjects', assignSubjectsToClassById);
router.delete('/classes/delete-all', deleteAllClasses); // Must come before /classes/:id to avoid route conflict
router.delete('/classes/:id', deleteClass);
router.post('/classes/promote', promoteClasses);
router.post('/classes/:classNumber/assign-subjects', assignSubjectsToClass);

// Teacher Management Routes
router.get('/teachers', getTeachers);
router.post('/teachers', addAdminIdToBody, createTeacher);
router.post('/teachers/upload', upload.single('file'), uploadTeachersCsv);
router.put('/teachers/:id', verifyDataOwnership(Teacher), updateTeacher);
router.post('/teachers/:id/reset-password', verifyDataOwnership(Teacher), resetTeacherPassword);
router.delete('/teachers/:id', verifyDataOwnership(Teacher), deleteTeacher);
router.post('/teachers/:teacherId/assign-subjects', assignSubjects);
router.post('/teachers/:teacherId/assign-classes', assignClasses);
router.put('/teachers/:teacherId/product-assignments', assignTeacherProductAssignments);

// Video/Course Management Routes - REMOVED (Admins cannot create content)
// router.post('/videos', addAdminIdToBody, createVideo);
// router.put('/videos/:id', verifyDataOwnership(Video), updateVideo);
// router.delete('/videos/:id', verifyDataOwnership(Video), deleteVideo);

// Assessment Management Routes - REMOVED (Admins cannot create assessments)
// router.post('/assessments', addAdminIdToBody, createAssessment);
// router.put('/assessments/:id', verifyDataOwnership(Assessment), updateAssessment);
// router.delete('/assessments/:id', verifyDataOwnership(Assessment), deleteAssessment);

// CSV Upload for Students (class, section, per-row password)
router.post('/students/upload', upload.single('file'), uploadStudentsCsv);

// School calendar (read-only; super admin creates events)
router.get('/calendar/events', getAdminCalendarEvents);

// Exam View Routes (Admins can only view Super Admin created exams)
router.get('/exams/viewable', getViewableExams); // View Super Admin created exams for their board
router.get('/exams/:examId/view', getExamDetails); // View exam details
router.get('/exam-results', getStudentExamResults); // View student exam results with filters
router.get('/exams/:examId/analytics', getExamPerformanceAnalytics); // View exam performance analytics

// Get Vishwam Edu content for admin's board
router.get(['/vishwam-edu-content', '/asli-prep-content'], async (req, res) => {
  try {
    const { subject, type, topic } = req.query;
    const adminId = req.adminId;
    
    console.log('📚 Fetching Vishwam Edu content for admin:', adminId);
    console.log('Query params:', { subject, type, topic });
    
    // Remove board restrictions - show all content to all admins
    // Content is filtered only by class/subject, not by board
    console.log('📚 Fetching all content (board restrictions removed)');

    const { getAdminSchoolProgramContext, applySchoolProgramContentFilters, isAllowedContentType } =
      await import('../utils/schoolProgram.js');
    const programCtx = await getAdminSchoolProgramContext(adminId);

    if (type && type !== 'all' && !isAllowedContentType(type, programCtx.isVishwamEduExclusive)) {
      return res.json({ success: true, data: [] });
    }
    
    // Match Super Admin catalog: active content on active subjects only (no soft-deleted rows).
    const activeSubjectIds = await getActiveCatalogSubjectIds();
    const activeIdSet = buildActiveSubjectIdSet(activeSubjectIds);

    const query = {
      isActive: true,
      subject: { $in: activeSubjectIds },
      $or: [
        { contentChannel: { $exists: false } },
        { contentChannel: null },
        { contentChannel: 'curriculum' },
        { contentChannel: 'learning_path' },
      ],
    };

    if (subject && subject !== 'all' && mongoose.Types.ObjectId.isValid(subject)) {
      const sid = String(subject);
      if (activeIdSet.has(sid)) {
        query.subject = new mongoose.Types.ObjectId(sid);
      } else {
        return res.json({ success: true, data: [] });
      }
    }

    if (type && type !== 'all') {
      query.type = type;
    }

    if (topic && topic.trim()) {
      query.topic = { $regex: topic.trim(), $options: 'i' };
    }

    console.log('📋 Content query:', JSON.stringify(query, null, 2));

    let contents = await Content.find(query)
      .populate('subject', 'name isActive classNumber board stateName')
      .sort({ createdAt: -1 })
      .lean();

    contents = filterContentRowsForActiveCatalog(contents, activeIdSet);

    // Learning-path YouTube videos are always visible to school admins (not gated by TextBook-only program).
    const learningPathRows = contents.filter((row) => row?.contentChannel === 'learning_path');
    const otherRows = contents.filter((row) => row?.contentChannel !== 'learning_path');
    contents = [
      ...learningPathRows,
      ...applySchoolProgramContentFilters(otherRows, programCtx),
    ];

    console.log(`✅ Found ${contents.length} active catalog contents`);

    const { enrichContentDurations } = await import('../utils/enrichContentDurations.js');
    contents = await enrichContentDurations(contents);

    res.json({
      success: true,
      data: contents,
    });
  } catch (error) {
    console.error('❌ Error fetching Vishwam Edu content for admin:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch content', error: error.message });
  }
});

// Removed: POST /exams, PUT /exams/:id, DELETE /exams/:id
// Removed: POST /exams/:examId/questions, PUT /questions/:questionId, DELETE /questions/:questionId
// Admins can NO LONGER create, edit, or delete exams

// Teacher daily work diaries for this school (admin) or all (super-admin)
router.get('/teacher-work-diary', async (req, res) => {
  try {
    const { teacherId, limit = '60' } = req.query;
    const q = {};
    if (req.adminId) {
      q.adminId = req.adminId;
    }
    if (teacherId && mongoose.Types.ObjectId.isValid(String(teacherId))) {
      q.teacherId = new mongoose.Types.ObjectId(String(teacherId));
    }
    const lim = Math.min(parseInt(String(limit), 10) || 60, 200);
    const entries = await TeacherWorkDiary.find(q)
      .sort({ forDate: -1 })
      .limit(lim)
      .populate('teacherId', 'fullName email')
      .populate('classId', 'classNumber section name')
      .lean();
    res.json({ success: true, data: entries });
  } catch (error) {
    console.error('Admin teacher-work-diary error:', error);
    res.status(500).json({ success: false, message: 'Failed to load teacher diaries' });
  }
});

router.use('/omr', requireSchoolOmrAccess);
router.get('/omr/assessments', listAdminOmrAssessments);
router.get('/omr/assessments/:id/results', noStoreJson, listAdminOmrResults);
router.get('/omr/assessments/:id/leaderboard', getAdminOmrLeaderboard);
router.get('/omr/school-summary', getAdminOmrSchoolSummary);
router.get('/omr/test-reports', listAdminOmrTestReports);
router.get('/omr/test-report', getAdminOmrTestReport);

export default router;
