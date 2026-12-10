import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Video from '../models/Video.js';
import Teacher from '../models/Teacher.js';
import Assessment from '../models/Assessment.js';
import Exam from '../models/Exam.js';
import ExamResult from '../models/ExamResult.js';
import Content from '../models/Content.js';
import Subject from '../models/Subject.js';
import Class from '../models/Class.js';
import RiskAnalysisReport from '../models/RiskAnalysisReport.js';
import {
  isRazorpayConfigured,
  fetchRazorpayPayments,
  fetchRazorpaySubscriptions,
  fetchBillingForAdminEmail,
} from '../services/razorpayService.js';
import {
  CURRICULUM_BOARDS,
  isValidCurriculumBoard,
  isStoredCurriculumBoard,
  resolveAdminStoredBoard,
  resolveUserDisplayBoard,
} from '../constants/boards.js';
import School from '../models/School.js';
import {
  normalizeSchoolDetails,
  buildSchoolFieldsFromBody,
  applySchoolToAdminUser,
  formatSchoolListItem,
  findSchoolByAdminId,
  deleteSchoolById,
  resolveSchoolAndAdminByParamId,
  normalizePhoneTenDigits,
  isValidOptionalPhoneTenDigits,
  assertSchoolCodeAvailable,
  cleanupStaleSchoolCreateArtifacts,
} from '../services/schoolService.js';
import { SUPER_ADMIN_CREDENTIALS_LIST } from '../constants/superAdminConstants.js';

// Super Admin Login
export const superAdminLogin = async (req, res) => {
  try {
    const { authenticateWithUsernamePassword } = await import('../services/authLoginService.js');
    const result = await authenticateWithUsernamePassword(req.body);
    if (result.status === 200 && result.body?.user?.role === 'super-admin') {
      return res.status(200).json(result.body);
    }
    return res.status(401).json({ success: false, message: 'Invalid username or password' });
  } catch (error) {
    console.error('Super admin login error:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Get Dashboard Stats (Global view for Super Admin)
export const getDashboardStats = async (req, res) => {
  try {
    const [
      totalUsers,
      totalTeachers,
      totalVideos,
      totalContentItems,
      totalAssessments,
      totalExams,
      totalAdmins,
      totalStudents,
      totalExamResults,
      activeVideos,
      activeAssessments,
      examResultFacets,
    ] = await Promise.all([
      User.countDocuments(),
      Teacher.countDocuments(),
      Video.countDocuments(),
      Content.countDocuments(),
      Assessment.countDocuments(),
      Exam.countDocuments(),
      School.countDocuments({}),
      User.countDocuments({ role: 'student' }),
      ExamResult.countDocuments(),
      Video.countDocuments({ isActive: true }),
      Assessment.countDocuments({ isActive: true }),
      // Compute pass rate and active-student count inside Mongo instead of
      // pulling every ExamResult into Node and filtering in JS.
      ExamResult.aggregate([
        {
          $facet: {
            passing: [{ $match: { percentage: { $gte: 40 } } }, { $count: 'count' }],
            activeStudents: [{ $group: { _id: '$userId' } }, { $count: 'count' }],
          },
        },
      ]),
    ]);

    const passingCount = examResultFacets[0]?.passing[0]?.count || 0;
    const activeStudents = examResultFacets[0]?.activeStudents[0]?.count || 0;

    // Calculate engagement metrics
    const avgExamsPerStudent = totalStudents > 0 ? (totalExamResults / totalStudents).toFixed(1) : 0;
    const contentEngagement = totalContentItems + totalAssessments + totalExams;

    // Calculate pass rate from real exam results (assuming passing is >= 40%)
    const passRate = totalExamResults > 0 ? ((passingCount / totalExamResults) * 100).toFixed(1) : 0;

    // Calculate active students (students who have taken at least one exam)
    const activeStudentsPercentage = totalStudents > 0 ? ((activeStudents / totalStudents) * 100).toFixed(0) : 0;

    res.json({
      success: true,
      data: {
        totalUsers,
        totalStudents,
        totalTeachers,
        totalAdmins,
        courses: totalContentItems,
        totalContent: totalContentItems,
        totalVideos,
        assessments: totalAssessments,
        exams: totalExams,
        examResults: totalExamResults,
        activeVideos,
        activeAssessments,
        avgExamsPerStudent,
        contentEngagement,
        passRate: parseFloat(passRate),
        activeStudents,
        activeStudentsPercentage: parseFloat(activeStudentsPercentage),
        superAdmins: 1
      }
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch stats' });
  }
};

// Get all schools from schools collection (canonical table)
export const getAllSchools = async (req, res) => {
  try {
    const schools = await School.find().sort({ name: 1 }).lean();
    res.json({
      success: true,
      data: schools.map((s) => ({
        schoolId: s._id,
        adminUserId: s.adminUserId,
        name: s.name,
        board: s.board,
        curriculumBoard: s.curriculumBoard,
        isVishwamEduExclusive: s.isVishwamEduExclusive,
        isActive: s.isActive,
        place: s.place,
        schoolDetails: s.schoolDetails,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
    });
  } catch (error) {
    console.error('Get all schools error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch schools' });
  }
};

// Get All Admins with comprehensive analytics (schools table + admin login)
export const getAllAdmins = async (req, res) => {
  try {
    const lite = String(req.query.lite || req.query.picker || '') === '1';

    // Fast path for pickers (OMR, exams, etc.) — no per-school analytics aggregations.
    if (lite) {
      const schools = await School.find()
        .sort({ name: 1 })
        .select('name schoolCode adminUserId contactPerson isActive')
        .lean();
      const adminIds = schools.map((s) => s.adminUserId).filter(Boolean);
      const admins = adminIds.length
        ? await User.find({ _id: { $in: adminIds } })
            .select('fullName name username email schoolName isActive')
            .lean()
        : [];
      const adminById = new Map(admins.map((a) => [a._id.toString(), a]));

      const data = schools
        .map((school) => {
          const admin = adminById.get(school.adminUserId?.toString() || '');
          const adminUserId = (admin?._id || school.adminUserId)?.toString();
          if (!adminUserId) return null;
          return {
            id: adminUserId,
            _id: adminUserId,
            adminUserId,
            schoolId: school._id?.toString(),
            name: admin?.fullName || admin?.name || school.contactPerson || '',
            username: admin?.username || '',
            email: admin?.email || '',
            schoolName: school.name || admin?.schoolName || '',
            schoolCode: school.schoolCode || '',
            contactPerson: school.contactPerson || '',
            isActive: admin?.isActive !== false && school.isActive !== false,
            status: admin?.isActive !== false && school.isActive !== false ? 'Active' : 'Inactive',
          };
        })
        .filter(Boolean);

      return res.json({ success: true, data });
    }

    const schools = await School.find().sort({ name: 1 }).lean();
    const adminIds = schools.map((s) => s.adminUserId).filter(Boolean);

    const admins = adminIds.length
      ? await User.find({ _id: { $in: adminIds } }).select('-password').lean()
      : [];
    const adminById = new Map(admins.map((a) => [a._id.toString(), a]));

    const [
      studentsByAdminAgg,
      studentsViaExamAgg,
      teachersByAdminAgg,
      videosByAdminAgg,
      assessmentsByAdminAgg,
      examsByAdminAgg,
      examStatsByAdminAgg,
    ] = await Promise.all([
      User.aggregate([
        { $match: { role: 'student', assignedAdmin: { $in: adminIds } } },
        { $group: { _id: '$assignedAdmin', userIds: { $addToSet: '$_id' } } },
      ]),
      ExamResult.aggregate([
        { $match: { adminId: { $in: adminIds }, userId: { $ne: null } } },
        { $group: { _id: { adminId: '$adminId', userId: '$userId' } } },
        { $group: { _id: '$_id.adminId', userIds: { $addToSet: '$_id.userId' } } },
      ]),
      Teacher.aggregate([
        { $match: { adminId: { $in: adminIds } } },
        { $group: { _id: '$adminId', count: { $sum: 1 } } },
      ]),
      Video.aggregate([
        { $match: { adminId: { $in: adminIds } } },
        { $group: { _id: '$adminId', count: { $sum: 1 } } },
      ]),
      Assessment.aggregate([
        { $match: { adminId: { $in: adminIds } } },
        { $group: { _id: '$adminId', count: { $sum: 1 } } },
      ]),
      Exam.aggregate([
        { $match: { adminId: { $in: adminIds } } },
        { $group: { _id: '$adminId', count: { $sum: 1 } } },
      ]),
      // Per-admin exam performance totals computed in Mongo — topStudents/recentResults/
      // subjectPerformance used to be built by pulling every ExamResult doc into Node;
      // no frontend consumer reads those fields, so only the summary totals are kept.
      ExamResult.aggregate([
        { $match: { adminId: { $in: adminIds } } },
        {
          $group: {
            _id: '$adminId',
            totalExamsTaken: { $sum: 1 },
            totalQuestionsAnswered: { $sum: { $ifNull: ['$totalQuestions', 0] } },
            totalCorrectAnswers: { $sum: { $ifNull: ['$correctAnswers', 0] } },
            totalMarksObtained: { $sum: { $ifNull: ['$obtainedMarks', 0] } },
            totalMarksPossible: { $sum: { $ifNull: ['$totalMarks', 0] } },
          },
        },
      ]),
    ]);

    const mergeStudentCount = (adminIdStr) => {
      const assigned =
        studentsByAdminAgg.find((r) => r._id?.toString() === adminIdStr)?.userIds || [];
      const fromExams =
        studentsViaExamAgg.find((r) => r._id?.toString() === adminIdStr)?.userIds || [];
      return new Set([
        ...assigned.map((id) => id.toString()),
        ...fromExams.map((id) => id.toString()),
      ]).size;
    };

    const countMap = (aggRows) =>
      new Map(aggRows.map((r) => [r._id?.toString(), r.count || 0]));

    const teacherCountMap = countMap(teachersByAdminAgg);
    const videoCountMap = countMap(videosByAdminAgg);
    const assessmentCountMap = countMap(assessmentsByAdminAgg);
    const examCountMap = countMap(examsByAdminAgg);

    const examStatsMap = new Map(examStatsByAdminAgg.map((r) => [r._id?.toString(), r]));

    const adminsWithAnalytics = schools.map((school) => {
        const admin = adminById.get(school.adminUserId?.toString());
        const adminKey = school.adminUserId?.toString() || '';
        if (!adminKey) {
          return formatSchoolListItem(school, null, {
            students: 0,
            teachers: 0,
            videos: 0,
            assessments: 0,
            exams: 0,
            totalExamsTaken: 0,
            averageScore: 0,
            averageAccuracy: 0,
            analytics: {
              topStudents: [],
              recentResults: [],
              subjectPerformance: [],
              totalQuestionsAnswered: 0,
              totalCorrectAnswers: 0,
              totalMarksObtained: 0,
              totalMarksPossible: 0,
            },
          });
        }
        const studentCount = mergeStudentCount(adminKey);
        const teacherCount = teacherCountMap.get(adminKey) || 0;
        const videoCount = videoCountMap.get(adminKey) || 0;
        const assessmentCount = assessmentCountMap.get(adminKey) || 0;
        const examCount = examCountMap.get(adminKey) || 0;
        const examStats = examStatsMap.get(adminKey);

        // Exam performance totals — computed in Mongo via aggregation (see examStatsByAdminAgg above).
        const totalExamsTaken = examStats?.totalExamsTaken || 0;
        const totalQuestionsAnswered = examStats?.totalQuestionsAnswered || 0;
        const totalCorrectAnswers = examStats?.totalCorrectAnswers || 0;
        const totalMarksObtained = examStats?.totalMarksObtained || 0;
        const totalMarksPossible = examStats?.totalMarksPossible || 0;

        const averageScore = totalMarksPossible > 0 ? (totalMarksObtained / totalMarksPossible * 100).toFixed(1) : 0;
        const averageAccuracy = totalQuestionsAnswered > 0 ? (totalCorrectAnswers / totalQuestionsAnswered * 100).toFixed(1) : 0;

        return formatSchoolListItem(school, admin, {
          students: studentCount,
          teachers: teacherCount,
          videos: videoCount,
          assessments: assessmentCount,
          exams: examCount,
          totalExamsTaken,
          averageScore,
          averageAccuracy,
          analytics: {
            // topStudents/recentResults/subjectPerformance previously required pulling every
            // ExamResult doc for every school into Node; no frontend consumer reads them, so
            // the shape is kept for API compatibility but the values are no longer computed.
            topStudents: [],
            recentResults: [],
            subjectPerformance: [],
            totalQuestionsAnswered,
            totalCorrectAnswers,
            totalMarksObtained,
            totalMarksPossible,
          },
        });
    });
    
    res.json({
      success: true,
      data: adminsWithAnalytics
    });
  } catch (error) {
    console.error('Get admins analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch admin analytics' });
  }
};

// Get detailed analytics for a specific admin
export const getAdminAnalytics = async (req, res) => {
  try {
    const { adminId } = req.params;
    
    // Verify admin exists
    const admin = await User.findById(adminId);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'Admin not found' });
    }
    
    // Get all exam results for this admin
    const examResults = await ExamResult.find({ adminId })
      .populate('userId', 'fullName email')
      .populate('examId', 'title subject')
      .sort({ completedAt: -1 });
    
    // Get all students assigned to this admin
    const students = await User.find({ role: 'student', assignedAdmin: adminId })
      .select('fullName email createdAt');
    
    // Get all teachers for this admin
    const teachers = await Teacher.find({ adminId })
      .select('fullName email department subjects createdAt');
    
    // Calculate comprehensive analytics
    const totalExamsTaken = examResults.length;
    const totalStudents = students.length;
    const totalTeachers = teachers.length;
    
    // Performance metrics
    const totalQuestionsAnswered = examResults.reduce((sum, result) => sum + result.totalQuestions, 0);
    const totalCorrectAnswers = examResults.reduce((sum, result) => sum + result.correctAnswers, 0);
    const totalMarksObtained = examResults.reduce((sum, result) => sum + result.obtainedMarks, 0);
    const totalMarksPossible = examResults.reduce((sum, result) => sum + result.totalMarks, 0);
    
    const averageScore = totalMarksPossible > 0 ? (totalMarksObtained / totalMarksPossible * 100).toFixed(1) : 0;
    const averageAccuracy = totalQuestionsAnswered > 0 ? (totalCorrectAnswers / totalQuestionsAnswered * 100).toFixed(1) : 0;
    
    // Student performance analysis
    const studentPerformance = {};
    examResults.forEach(result => {
      const studentId = result.userId._id.toString();
      if (!studentPerformance[studentId]) {
        studentPerformance[studentId] = {
          studentName: result.userId.fullName,
          studentEmail: result.userId.email,
          totalExams: 0,
          totalMarks: 0,
          totalPossibleMarks: 0,
          examHistory: []
        };
      }
      studentPerformance[studentId].totalExams += 1;
      studentPerformance[studentId].totalMarks += result.obtainedMarks;
      studentPerformance[studentId].totalPossibleMarks += result.totalMarks;
      studentPerformance[studentId].examHistory.push({
        examTitle: result.examTitle,
        score: result.percentage,
        marks: `${result.obtainedMarks}/${result.totalMarks}`,
        completedAt: result.completedAt
      });
    });
    
    // Calculate average scores for each student
    Object.values(studentPerformance).forEach(student => {
      student.averageScore = student.totalPossibleMarks > 0 
        ? (student.totalMarks / student.totalPossibleMarks * 100).toFixed(1)
        : 0;
    });
    
    // Sort students by performance
    const topPerformers = Object.values(studentPerformance)
      .sort((a, b) => parseFloat(b.averageScore) - parseFloat(a.averageScore))
      .slice(0, 10);
    
    // Subject-wise analysis
    const subjectAnalysis = {};
    examResults.forEach(result => {
      if (result.subjectWiseScore) {
        Object.entries(result.subjectWiseScore).forEach(([subject, data]) => {
          if (!subjectAnalysis[subject]) {
            subjectAnalysis[subject] = {
              totalQuestions: 0,
              correctAnswers: 0,
              totalMarks: 0,
              obtainedMarks: 0,
              examCount: 0
            };
          }
          subjectAnalysis[subject].totalQuestions += data.total;
          subjectAnalysis[subject].correctAnswers += data.correct;
          subjectAnalysis[subject].totalMarks += data.marks;
          subjectAnalysis[subject].obtainedMarks += data.marks;
          subjectAnalysis[subject].examCount += 1;
        });
      }
    });
    
    // Calculate subject-wise averages
    const subjectAnalytics = Object.entries(subjectAnalysis).map(([subject, data]) => ({
      subject,
      accuracy: data.totalQuestions > 0 ? (data.correctAnswers / data.totalQuestions * 100).toFixed(1) : 0,
      averageScore: data.totalMarks > 0 ? (data.obtainedMarks / data.totalMarks * 100).toFixed(1) : 0,
      totalQuestions: data.totalQuestions,
      correctAnswers: data.correctAnswers,
      examCount: data.examCount
    }));
    
    // Recent activity
    const recentActivity = examResults.slice(0, 20).map(result => ({
      type: 'exam_completed',
      studentName: result.userId.fullName,
      examTitle: result.examTitle,
      score: result.percentage,
      completedAt: result.completedAt
    }));
    
    res.json({
      success: true,
      data: {
        admin: {
          id: admin._id,
          name: admin.fullName,
          email: admin.email,
          joinDate: admin.createdAt
        },
        overview: {
          totalStudents,
          totalTeachers,
          totalExamsTaken,
          averageScore,
          averageAccuracy,
          totalQuestionsAnswered,
          totalCorrectAnswers,
          totalMarksObtained,
          totalMarksPossible
        },
        topPerformers,
        subjectAnalytics,
        recentActivity,
        allStudents: students,
        allTeachers: teachers
      }
    });
  } catch (error) {
    console.error('Get admin analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch admin analytics' });
  }
};

// Full school / admin profile + stats + Razorpay billing scoped to admin email
export const getAdminSchoolDetail = async (req, res) => {
  try {
    const { adminId } = req.params;
    if (!adminId) {
      return res.status(400).json({ success: false, message: 'School id is required' });
    }

    const admin = await User.findById(adminId).select('-password');
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'School not found' });
    }

    const { getProductAssignmentsForAdmin } = await import(
      '../services/productLicenseService.js'
    );

    const [assignedStudents, examStudentIds, teacherCount, productAssignments] =
      await Promise.all([
      User.find({ role: 'student', assignedAdmin: adminId }).select('_id').lean(),
      ExamResult.distinct('userId', { adminId, userId: { $ne: null } }),
      Teacher.countDocuments({ adminId }),
      getProductAssignmentsForAdmin(adminId),
    ]);
    const studentCount = new Set([
      ...assignedStudents.map((s) => s._id.toString()),
      ...examStudentIds.map((id) => id.toString()),
    ]).size;

    const sd =
      admin.schoolDetails && typeof admin.schoolDetails.toObject === 'function'
        ? admin.schoolDetails.toObject()
        : admin.schoolDetails || {};

    const displayBoard = resolveUserDisplayBoard(admin, null);

    const profile = {
      id: admin._id,
      name: admin.fullName,
      username: admin.username || '',
      email: admin.email || '',
      board: displayBoard || admin.board,
      schoolName: admin.schoolName,
      schoolLogo: admin.schoolLogo,
      contactPerson: admin.contactPerson,
      phone: admin.phone,
      secondaryContactPerson: admin.secondaryContactPerson,
      secondaryContactPhone: admin.secondaryContactPhone,
      place: admin.place,
      pin: admin.pin,
      state: sd.state || admin.place || '',
      schoolDetails: sd,
      permissions: admin.permissions || [],
      curriculumBoard:
        admin.curriculumBoard ||
        (isStoredCurriculumBoard(admin.board) ? String(admin.board).toUpperCase().trim() : 'CBSE'),
      isVishwamEduExclusive:
        admin.isAsliPrepExclusive === true || admin.board === 'ASLI_EXCLUSIVE_SCHOOLS',
      status: admin.isActive ? 'Active' : 'Inactive',
      joinDate: admin.createdAt,
    };

    let billing = {
      razorpayConfigured: isRazorpayConfigured(),
      razorpayError: null,
      payments: [],
      subscriptions: [],
    };
    try {
      billing = await fetchBillingForAdminEmail(admin.email);
    } catch (err) {
      billing.razorpayError = err.message || 'Billing lookup failed';
    }

    res.json({
      success: true,
      data: {
        profile,
        stats: { students: studentCount, teachers: teacherCount },
        productAssignments,
        billing,
      },
    });
  } catch (error) {
    console.error('Get admin school detail error:', error);
    res.status(500).json({ success: false, message: 'Failed to load school details' });
  }
};

/** GET /api/super-admin/admins/csv-template — direct CSV template download */
export const downloadSchoolsCsvTemplate = async (_req, res) => {
  try {
    const { buildSchoolCsvTemplateContent } = await import('../services/schoolCsvImport.js');
    const csv = buildSchoolCsvTemplateContent();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="schools-template.csv"');
    res.send(csv);
  } catch (error) {
    console.error('downloadSchoolsCsvTemplate error:', error);
    res.status(500).json({ success: false, message: 'Failed to generate CSV template' });
  }
};

/** CSV/XLSX bulk upload: creates schools + admin login users */
export const uploadSchoolsCsv = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const { processSchoolCsvUpload } = await import('../services/schoolCsvImport.js');
    const actorUser = {
      userId: req.user?.userId || req.user?.id,
      id: req.user?.userId || req.user?.id,
      username: req.user?.username || req.user?.fullName || 'Super Admin',
    };

    const result = await processSchoolCsvUpload(
      req.file.buffer,
      req.file.originalname || 'schools-upload.csv',
      actorUser,
    );

    res.json({
      success: true,
      message: `Imported ${result.created} of ${result.totalRows} school(s)`,
      ...result,
    });
  } catch (error) {
    console.error('uploadSchoolsCsv error:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to process CSV file',
      hint: 'Required columns: admin_name, username, password, school_name, school_code, city, district, state, product_code, classes_from, classes_to, max_students',
    });
  }
};

// Create New Admin (creates schools row + admin login user)
export const createAdmin = async (req, res) => {
  try {
    const {
      name,
      username: rawUsername,
      email,
      password,
      permissions,
      board,
      primaryProduct,
      primaryProductCode,
      productCodes,
      isAsliPrepExclusive: rawExclusive,
      schoolName,
      schoolLogo,
      contactPerson,
      phone,
      secondaryContactPerson,
      secondaryContactPhone,
      place,
      pin,
      state,
      schoolDetails: rawSchoolDetails
    } = req.body;
    
    const { normalizeLoginId, isValidUsername, buildAccountLookupFilter, normalizeOptionalContactEmail, isValidOptionalContactEmail, ensureUserOptionalEmailIndex, formatDuplicateKeyError } =
      await import('../utils/loginIdentity.js');
    const username = normalizeLoginId(rawUsername || email);
    const contactEmail = normalizeOptionalContactEmail(email);

    await ensureUserOptionalEmailIndex(User);

    if (!name || !username) {
      return res.status(400).json({
        success: false,
        message: 'Name and username are required',
      });
    }
    if (!isValidUsername(username)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be 3–40 characters (letters, numbers, . _ -)',
      });
    }
    if (!isValidOptionalContactEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Contact email is invalid when provided',
      });
    }

    const plainPassword = String(password || '').trim();
    if (!plainPassword || plainPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password is required and must be at least 6 characters',
      });
    }
    
    if (!schoolName || schoolName.trim() === '') {
      return res.status(400).json({ 
        success: false, 
        message: 'School name is required' 
      });
    }

    const schoolFields = buildSchoolFieldsFromBody(req.body);
    if (!schoolFields.name) {
      return res.status(400).json({ success: false, message: 'School name is required' });
    }
    if (!schoolFields.productAssignments?.length || !schoolFields.productCodes?.length) {
      return res.status(400).json({
        success: false,
        message:
          'Add at least one licensed product (book product or Abacus) with at least one class and max students per class for this school',
      });
    }
    if (
      !schoolFields.schoolDetails.city ||
      !schoolFields.schoolDetails.district ||
      !schoolFields.schoolDetails.state ||
      !schoolFields.schoolDetails.area
    ) {
      return res.status(400).json({
        success: false,
        message: 'City, district, state, and zone are required for school information'
      });
    }

    await cleanupStaleSchoolCreateArtifacts({
      schoolCode: req.body.schoolCode,
      username,
    });

    try {
      schoolFields.schoolCode = await assertSchoolCodeAvailable(req.body.schoolCode);
    } catch (codeErr) {
      return res.status(400).json({
        success: false,
        message: codeErr.message || 'Invalid school code',
      });
    }

    if (
      !isValidOptionalPhoneTenDigits(schoolFields.phone) ||
      !isValidOptionalPhoneTenDigits(schoolFields.secondaryContactPhone)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Phone numbers must be exactly 10 digits, or left empty',
      });
    }

    // Check if admin already exists (including soft-deleted or inactive ones)
    const lookup = buildAccountLookupFilter(username);
    const existingAdmin = lookup ? await User.findOne(lookup) : null;
    if (existingAdmin) {
      if (existingAdmin.role === 'admin') {
        const linkedSchool = existingAdmin._id
          ? await School.findOne({ adminUserId: existingAdmin._id }).select('_id').lean()
          : null;
        if (!linkedSchool) {
          console.log(`Removing orphan admin login "${username}" (no school row)…`);
          await User.deleteOne({ _id: existingAdmin._id });
        } else if (!existingAdmin.isActive) {
          console.log(`Removing inactive admin "${username}" and orphan school row…`);
          await School.deleteOne({ _id: linkedSchool._id });
          await User.deleteOne({ _id: existingAdmin._id });
        } else {
          return res.status(400).json({
            success: false,
            message: 'Admin with this username already exists',
            hint: 'If you deleted this school, please wait a moment and try again',
            duplicateField: 'username',
            duplicateValue: username,
          });
        }
      } else if (!existingAdmin.isActive) {
        console.log(`Found inactive ${existingAdmin.role} with username ${username}, removing…`);
        await User.deleteOne({ _id: existingAdmin._id });
      } else {
        return res.status(400).json({
          success: false,
          message: `Username "${username}" is already used by a ${existingAdmin.role} account. Choose a different admin username.`,
          duplicateField: 'username',
          duplicateValue: username,
        });
      }
    }
    
    const hashedPassword = await bcrypt.hash(plainPassword, 10);

    let school = null;
    let newAdmin = null;

    try {
      school = await School.create({
        ...schoolFields,
        contactPerson: schoolFields.contactPerson || name.trim(),
        isActive: true,
        createdBySuperAdminId:
          req.user?.userId && String(req.user.userId) !== 'super-admin-001'
            ? req.user.userId
            : req.user?.id && String(req.user.id) !== 'super-admin-001'
              ? req.user.id
              : undefined,
        createdBySuperAdminUsername: String(req.user?.username || req.user?.fullName || 'Super Admin').slice(
          0,
          120,
        ),
      });

      newAdmin = new User({
        fullName: name.trim(),
        username,
        password: hashedPassword,
        role: 'admin',
        permissions: permissions || [],
        isActive: true,
      });
      newAdmin.registrationNumber = undefined;
      if (contactEmail) {
        newAdmin.email = contactEmail;
      } else {
        newAdmin.email = undefined;
      }
      applySchoolToAdminUser(newAdmin, school);
      await newAdmin.save();

      school.adminUserId = newAdmin._id;
      await school.save();
    } catch (createErr) {
      if (newAdmin?._id) {
        await User.deleteOne({ _id: newAdmin._id }).catch(() => {});
      }
      if (school?._id) {
        await School.deleteOne({ _id: school._id }).catch(() => {});
      }
      throw createErr;
    }

    try {
      const { provisionClassesForSchoolAdmin } = await import(
        '../services/schoolClassProvisioning.js'
      );
      await provisionClassesForSchoolAdmin(
        newAdmin._id,
        school.toObject(),
        schoolFields.productAssignments,
      );
    } catch (provErr) {
      console.error('Class provisioning failed after school create (school kept):', provErr);
    }

    console.log('School + admin created:', {
      schoolId: school._id,
      adminId: newAdmin._id,
      email: newAdmin.email,
      schoolName: school.name,
    });

    res.json({
      success: true,
      message: 'School and admin created successfully',
      data: formatSchoolListItem(school.toObject(), newAdmin.toObject(), {
        students: 0,
        teachers: 0,
        videos: 0,
        assessments: 0,
        exams: 0,
      }),
    });
  } catch (error) {
    console.error('Create admin error:', error);
    console.error('Create admin error stack:', error.stack);
    
    // Provide more specific error messages
    let errorMessage = 'Failed to create admin';
    let status = 500;
    
    if (error.name === 'ValidationError') {
      status = 400;
      errorMessage = `Validation error: ${Object.values(error.errors).map((e) => e.message).join(', ')}`;
    } else if (error.code === 11000) {
      status = 400;
      const { formatDuplicateKeyError } = await import('../utils/loginIdentity.js');
      const dupKey = error.keyPattern || {};
      errorMessage = formatDuplicateKeyError(error, {
        username: 'Admin with this username already exists',
        email: 'This contact email is already in use',
        schoolCode: 'A school with this school code already exists. Use a different school code.',
        emailEmpty:
          'Could not create school admin — retry once. If it persists, restart the API server to clear legacy email records.',
      });
      if (!errorMessage) {
        if (dupKey.schoolCode) {
          errorMessage =
            'A school with this school code already exists. Use a different school code.';
        } else if (dupKey.username) {
          errorMessage = 'Admin with this username already exists';
        } else if (dupKey.adminUserId) {
          errorMessage = 'This school is already linked to an admin account';
        } else {
          errorMessage =
            'A school with the same school code or contact number already exists';
        }
      }
    } else if (error.message) {
      errorMessage = error.message;
      if (
        error.message.includes('School code') ||
        error.message.includes('already used') ||
        error.message.includes('already exists')
      ) {
        status = 400;
      }
    }
    
    res.status(status).json({ 
      success: false, 
      message: errorMessage,
      duplicateField: error.code === 11000 && error.keyPattern
        ? Object.keys(error.keyPattern)[0]
        : undefined,
      duplicateValue: error.code === 11000 && error.keyValue
        ? Object.values(error.keyValue)[0]
        : undefined,
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Update Admin (syncs schools collection + admin login user)
export const updateAdmin = async (req, res) => {
  try {
    const {
      name,
      username: rawUsername,
      email,
      password,
      permissions,
      isActive,
      board,
      isVishwamEduExclusive,
      schoolName,
      schoolDetails: rawSchoolDetails,
    } = req.body;
    const paramId = req.params.id;

    const { normalizeLoginId, isValidUsername, buildAccountLookupFilter } = await import(
      '../utils/loginIdentity.js'
    );

    console.log('📝 Updating admin:', paramId, { name, username: rawUsername, board, schoolName, isActive });

    const { admin, school } = await resolveSchoolAndAdminByParamId(paramId);
    if (!admin) {
      console.error('Admin not found for param:', paramId);
      return res.status(404).json({ success: false, message: 'School not found' });
    }

    const adminId = admin._id.toString();
    const userUpdate = {};

    if (name !== undefined && name !== null && name.trim() !== '') {
      userUpdate.fullName = name.trim();
    }
    if (rawUsername !== undefined && rawUsername !== null && String(rawUsername).trim() !== '') {
      const username = normalizeLoginId(rawUsername);
      if (!isValidUsername(username)) {
        return res.status(400).json({
          success: false,
          message: 'Username must be 3–40 characters (letters, numbers, . _ -)',
        });
      }
      if (username !== normalizeLoginId(admin.username || '')) {
        const lookup = buildAccountLookupFilter(username);
        const existingUser = lookup ? await User.findOne(lookup) : null;
        if (existingUser && existingUser._id.toString() !== adminId) {
          return res.status(400).json({ success: false, message: 'Username already exists' });
        }
        userUpdate.username = username;
      }
    }
    if (email !== undefined) {
      const { normalizeOptionalContactEmail } = await import('../utils/loginIdentity.js');
      const emailLower = normalizeOptionalContactEmail(email);
      const current = normalizeOptionalContactEmail(admin.email);
      if (emailLower !== current) {
        userUpdate.email = emailLower;
      }
    }
    if (permissions !== undefined) userUpdate.permissions = permissions;
    if (isActive !== undefined) userUpdate.isActive = Boolean(isActive);

    if (password !== undefined && password !== null && String(password).trim() !== '') {
      const plainPassword = String(password).trim();
      if (plainPassword.length < 6) {
        return res.status(400).json({
          success: false,
          message: 'Password must be at least 6 characters',
        });
      }
      userUpdate.password = await bcrypt.hash(plainPassword, 10);
    }

    const schoolProfileTouched =
      schoolName !== undefined ||
      req.body.schoolCode !== undefined ||
      req.body.schoolLogo !== undefined ||
      req.body.contactPerson !== undefined ||
      req.body.phone !== undefined ||
      req.body.secondaryContactPerson !== undefined ||
      req.body.secondaryContactPhone !== undefined ||
      req.body.pin !== undefined ||
      rawSchoolDetails !== undefined ||
      req.body.state !== undefined ||
      board !== undefined ||
      req.body.primaryProductCode !== undefined ||
      req.body.productCodes !== undefined ||
      req.body.productAssignments !== undefined ||
      isVishwamEduExclusive !== undefined;

    let updatedSchool = school;

    if (schoolProfileTouched) {
      const schoolFields = buildSchoolFieldsFromBody(req.body, { existingSchool: school });
      if (schoolName !== undefined && schoolName !== null && !schoolFields.name) {
        return res.status(400).json({ success: false, message: 'School name is required' });
      }
      if (
        !schoolFields.schoolDetails.city ||
        !schoolFields.schoolDetails.district ||
        !schoolFields.schoolDetails.state ||
        !schoolFields.schoolDetails.area
      ) {
        return res.status(400).json({
          success: false,
          message: 'City, district, state, and zone are required for school information',
        });
      }

      const codeInput =
        req.body.schoolCode !== undefined && req.body.schoolCode !== null
          ? req.body.schoolCode
          : school?.schoolCode;
      try {
        schoolFields.schoolCode = await assertSchoolCodeAvailable(
          codeInput,
          school?._id,
        );
      } catch (codeErr) {
        return res.status(400).json({
          success: false,
          message: codeErr.message || 'Invalid school code',
        });
      }

      if (
        !isValidOptionalPhoneTenDigits(schoolFields.phone) ||
        !isValidOptionalPhoneTenDigits(schoolFields.secondaryContactPhone)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Phone numbers must be exactly 10 digits, or left empty',
        });
      }
      if (isActive !== undefined) {
        schoolFields.isActive = Boolean(isActive);
      }

      if (school) {
        updatedSchool = await School.findByIdAndUpdate(school._id, schoolFields, {
          new: true,
          runValidators: true,
        });
      } else {
        updatedSchool = await School.create({
          ...schoolFields,
          adminUserId: admin._id,
          contactPerson: schoolFields.contactPerson || admin.fullName || '',
          isActive: isActive !== undefined ? Boolean(isActive) : admin.isActive !== false,
        });
        if (!admin.schoolId) {
          userUpdate.schoolId = updatedSchool._id;
        }
      }

      applySchoolToAdminUser(userUpdate, updatedSchool);
    } else if (isActive !== undefined && school) {
      updatedSchool = await School.findByIdAndUpdate(
        school._id,
        { isActive: Boolean(isActive) },
        { new: true }
      );
    }

    console.log('Update data:', userUpdate);

    const updatedAdmin = await User.findByIdAndUpdate(adminId, userUpdate, {
      new: true,
      runValidators: false,
    });

    if (!updatedAdmin) {
      return res.status(500).json({ success: false, message: 'Failed to update admin' });
    }

    if (updatedSchool?.productAssignments?.length) {
      const { provisionClassesForSchoolAdmin } = await import(
        '../services/schoolClassProvisioning.js'
      );
      await provisionClassesForSchoolAdmin(
        adminId,
        updatedSchool.toObject?.() || updatedSchool,
        updatedSchool.productAssignments,
      );
    }

    // Only revoke the Abacus portal (deactivates every teacher/student profile
    // under it) when the super admin EXPLICITLY edited the product list AND
    // that edit actually dropped Abacus — never as an inferred side effect of
    // an unrelated field edit (contact info, active toggle, etc.) that happens
    // to also touch `board`/`primaryProductCode`. schoolProfileTouched alone
    // was too broad a gate for a destructive action; see the ARCHITECTURE
    // NOTE in schoolService.js buildSchoolFieldsFromBody for the companion
    // fix (that function no longer treats board/primaryProductCode as "replace
    // the whole product list" either — this check is defense in depth on top
    // of that, not a substitute for it).
    const productsExplicitlyTouched =
      req.body.productAssignments !== undefined || req.body.productCodes !== undefined;
    if (productsExplicitlyTouched && updatedSchool) {
      const { normalizeProductCode } = await import('../constants/products.js');
      const hadAbacusBefore = (school?.productCodes || [])
        .map((c) => normalizeProductCode(c))
        .some((c) => c === 'ABACUS');
      const hasAbacusNow = (updatedSchool.productCodes || [])
        .map((c) => normalizeProductCode(c))
        .some((c) => c === 'ABACUS');
      if (hadAbacusBefore && !hasAbacusNow) {
        const { revokeAbacusPortalForLmsAdmin } = await import('../services/abacusService.js');
        await revokeAbacusPortalForLmsAdmin(adminId);
      }
    }

    console.log('✅ Admin updated successfully:', updatedAdmin.email, updatedAdmin.board);
    if (updatedSchool) {
      console.log('✅ School record synced:', updatedSchool.name, updatedSchool._id);
    }

    const boardSyncFields = {};
    if (userUpdate.board !== undefined) boardSyncFields.board = userUpdate.board;
    if (userUpdate.curriculumBoard !== undefined) {
      boardSyncFields.curriculumBoard = userUpdate.curriculumBoard;
    }
    if (userUpdate.isAsliPrepExclusive !== undefined) {
      boardSyncFields.isAsliPrepExclusive = userUpdate.isAsliPrepExclusive;
    }
    if (Object.keys(boardSyncFields).length > 0) {
      const studentSync = await User.updateMany(
        { role: 'student', assignedAdmin: adminId },
        { $set: boardSyncFields }
      );
      console.log(
        `📋 Synced board fields to ${studentSync.modifiedCount} student(s) for admin ${adminId}`
      );
    }

    const schoolLean = updatedSchool?.toObject?.() || updatedSchool;
    const adminLean = updatedAdmin.toObject();

    res.json({
      success: true,
      message: 'Admin updated successfully',
      data: formatSchoolListItem(schoolLean, adminLean),
    });
  } catch (error) {
    console.error('❌ Update admin error:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to update admin', error: error.message });
  }
};

// Delete Admin (School) - Cascading deletion
/** POST /api/super-admin/admins/:id/reset-password */
export const resetAdminPassword = async (req, res) => {
  try {
    const password = String(req.body?.password || '').trim();
    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters',
      });
    }

    const { admin } = await resolveSchoolAndAdminByParamId(req.params.id);
    if (!admin || admin.role !== 'admin') {
      return res.status(404).json({ success: false, message: 'School admin not found' });
    }

    admin.password = await bcrypt.hash(password, 10);
    await admin.save();

    res.json({
      success: true,
      message: 'Admin password reset successfully',
      data: { id: admin._id, username: admin.username },
    });
  } catch (error) {
    console.error('Reset admin password error:', error);
    res.status(500).json({ success: false, message: 'Failed to reset admin password' });
  }
};

export const deleteAdmin = async (req, res) => {
  try {
    const paramId = req.params.id;
    const { admin, school } = await resolveSchoolAndAdminByParamId(paramId);

    if (!admin && !school) {
      return res.status(404).json({ success: false, message: 'School not found' });
    }

    const adminId = admin?._id?.toString() || school?.adminUserId?.toString();
    const adminEmail = admin?.email || school?.name || 'unknown';
    console.log(
      `🗑️ Starting deletion of school: ${adminEmail} (param: ${paramId}, admin: ${adminId || 'none'}, school: ${school?._id || 'none'})`
    );

    if (!adminId) {
      if (school?._id) {
        await deleteSchoolById(school._id);
      }
      return res.json({
        success: true,
        message: 'School record deleted successfully',
        deletedEmail: adminEmail,
      });
    }
    
    // Import all required models
    const Teacher = (await import('../models/Teacher.js')).default;
    const Video = (await import('../models/Video.js')).default;
    const Assessment = (await import('../models/Assessment.js')).default;
    const Exam = (await import('../models/Exam.js')).default;
    const ExamResult = (await import('../models/ExamResult.js')).default;
    const Question = (await import('../models/Question.js')).default;
    const Class = (await import('../models/Class.js')).default;
    const Stream = (await import('../models/Stream.js')).default;
    
    // Get all exams created by this admin to delete their results and questions
    const adminExams = await Exam.find({ adminId: adminId });
    const examIds = adminExams.map(exam => exam._id);
    
    // Delete all related data in parallel
    const deletionResults = await Promise.all([
      // Delete all students assigned to this admin
      User.deleteMany({ assignedAdmin: adminId }),
      // Delete all teachers assigned to this admin
      Teacher.deleteMany({ adminId }),
      // Delete all videos created by this admin
      Video.deleteMany({ adminId }),
      // Delete all assessments created by this admin
      Assessment.deleteMany({ adminId }),
      // Delete all exams created by this admin
      Exam.deleteMany({ adminId }),
      // Delete all exam results for exams created by this admin
      ExamResult.deleteMany({ adminId }),
      // Also delete exam results for the specific exams
      ExamResult.deleteMany({ examId: { $in: examIds } }),
      // Delete all questions created by this admin
      Question.deleteMany({ adminId }),
      // Delete all classes assigned to this admin
      Class.deleteMany({ assignedAdmin: adminId }),
      // Delete all streams created by this admin
      Stream.deleteMany({ adminId }),
      // Finally, delete the admin login user
      User.deleteOne({ _id: adminId }),
      // Remove canonical school row from schools collection
      school?._id
        ? School.deleteOne({ _id: school._id })
        : School.deleteOne({ adminUserId: adminId }),
    ]);
    
    // Verify the admin was actually deleted
    const verifyDeletion = await User.findById(adminId);
    if (verifyDeletion) {
      console.error(`❌ WARNING: Admin ${adminId} still exists after deletion attempt!`);
      // Force delete using deleteOne
      await User.deleteOne({ _id: adminId });
    }
    
    // Also verify by email to ensure no duplicate exists
    const verifyByEmail = await User.findOne({ email: adminEmail.toLowerCase() });
    if (verifyByEmail && verifyByEmail._id.toString() === adminId) {
      console.error(`❌ WARNING: Admin with email ${adminEmail} still exists! Force deleting...`);
      await User.deleteOne({ email: adminEmail.toLowerCase() });
    }
    
    console.log(`✅ Successfully deleted school (admin) ${adminId} (${adminEmail}) and all associated data`);
    console.log(`   Deleted: ${deletionResults[0].deletedCount} students, ${deletionResults[1].deletedCount} teachers, ${deletionResults[2].deletedCount} videos`);
    
    res.json({
      success: true,
      message: 'School and all associated data (students, teachers, exams, results, content) deleted successfully',
      deletedEmail: adminEmail // Return email so frontend knows it can be reused
    });
  } catch (error) {
    console.error('Delete school error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete school', error: error.message });
  }
};

// Get All Users (Global view)
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find()
      .populate('assignedAdmin', 'fullName email')
      .select('-password')
      .sort({ createdAt: -1 });
    
    res.json({
      success: true,
      data: users
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch users' });
  }
};

// Migrate all boards to ASLI_EXCLUSIVE_SCHOOLS
export const migrateAllBoards = async (req, res) => {
  try {
    console.log('🔄 Starting board migration to ASLI_EXCLUSIVE_SCHOOLS...');
    
    const oldBoards = ['CBSE_AP', 'CBSE_TS', 'STATE_AP', 'STATE_TS'];
    const newBoard = 'ASLI_EXCLUSIVE_SCHOOLS';
    
    let results = {
      users: 0,
      teachers: 0,
      exams: 0,
      examResults: 0,
      content: 0,
      subjects: 0,
      classes: 0
    };

    // Update Users (admins and students)
    const userUpdate = await User.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.users = userUpdate.modifiedCount;
    console.log(`✅ Updated ${results.users} users`);

    // Update Teachers
    const teacherUpdate = await Teacher.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.teachers = teacherUpdate.modifiedCount;
    console.log(`✅ Updated ${results.teachers} teachers`);

    // Update Exams
    const examUpdate = await Exam.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.exams = examUpdate.modifiedCount;
    console.log(`✅ Updated ${results.exams} exams`);

    // Update Exam Results
    const examResultUpdate = await ExamResult.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.examResults = examResultUpdate.modifiedCount;
    console.log(`✅ Updated ${results.examResults} exam results`);

    // Update Content
    const contentUpdate = await Content.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.content = contentUpdate.modifiedCount;
    console.log(`✅ Updated ${results.content} content items`);

    // Update Subjects
    const subjectUpdate = await Subject.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.subjects = subjectUpdate.modifiedCount;
    console.log(`✅ Updated ${results.subjects} subjects`);

    // Update Classes
    const classUpdate = await Class.updateMany(
      { board: { $in: oldBoards } },
      { $set: { board: newBoard } },
      { runValidators: false }
    );
    results.classes = classUpdate.modifiedCount;
    console.log(`✅ Updated ${results.classes} classes`);

    const totalUpdated = Object.values(results).reduce((sum, count) => sum + count, 0);
    
    console.log(`✅ Migration completed! Total records updated: ${totalUpdated}`);
    
    res.json({
      success: true,
      message: 'All boards migrated to ASLI_EXCLUSIVE_SCHOOLS successfully',
      results,
      totalUpdated
    });
  } catch (error) {
    console.error('❌ Migration error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to migrate boards', 
      error: error.message 
    });
  }
};

// Import subjects from existing content
export const importSubjectsFromContent = async (req, res) => {
  try {
    console.log('🔄 Starting subject import from content...');
    
    let results = {
      subjectsCreated: 0,
      subjectsSkipped: 0,
      contentUpdated: 0,
      errors: []
    };

    // Get all content items
    const allContent = await Content.find({ isActive: true })
      .populate('subject', 'name code classNumber description')
      .lean();

    console.log(`📚 Found ${allContent.length} content items`);

    // Map to store unique subjects by name + classNumber
    const subjectMap = new Map(); // key: "name_classNumber" -> subject data

    for (const content of allContent) {
      try {
        let subjectName = null;
        let subjectCode = null;
        let subjectClassNumber = null;
        let subjectDescription = null;
        let subjectId = null;

        // Try to get subject info from populated subject
        if (content.subject && content.subject._id) {
          subjectId = content.subject._id;
          subjectName = content.subject.name;
          subjectCode = content.subject.code;
          subjectClassNumber = content.subject.classNumber || content.classNumber;
          subjectDescription = content.subject.description;
        } else if (content.subject && typeof content.subject === 'object') {
          // Subject might be populated but not have _id (broken reference)
          subjectName = content.subject.name;
          subjectCode = content.subject.code;
          subjectClassNumber = content.subject.classNumber || content.classNumber;
          subjectDescription = content.subject.description;
        }

        // If we still don't have a name, skip this content
        if (!subjectName) {
          console.log(`⚠️  Content "${content.title}" has no subject name, skipping`);
          continue;
        }

        // Use classNumber from content if not from subject
        if (!subjectClassNumber && content.classNumber) {
          subjectClassNumber = content.classNumber;
        }

        // Create unique key
        const key = `${subjectName.toLowerCase().trim()}_${subjectClassNumber || 'none'}`;

        // Store subject info if not already stored
        if (!subjectMap.has(key)) {
          subjectMap.set(key, {
            name: subjectName,
            code: subjectCode,
            classNumber: subjectClassNumber,
            description: subjectDescription,
            originalId: subjectId,
            board: 'ASLI_EXCLUSIVE_SCHOOLS'
          });
        }
      } catch (error) {
        console.error(`❌ Error processing content "${content.title}":`, error.message);
        results.errors.push({
          content: content.title,
          error: error.message
        });
      }
    }

    console.log(`📋 Found ${subjectMap.size} unique subjects to process`);

    // For each unique subject, check if it exists, if not create it
    for (const [key, subjectData] of subjectMap.entries()) {
      try {
        // Check if subject already exists
        const existingSubject = await Subject.findOne({
          name: subjectData.name,
          classNumber: subjectData.classNumber || null,
          board: 'ASLI_EXCLUSIVE_SCHOOLS'
        });

        if (existingSubject) {
          console.log(`⏭️  Subject "${subjectData.name}" (Class ${subjectData.classNumber || 'N/A'}) already exists`);
          results.subjectsSkipped++;
          
          // Update content to reference this subject if it was referencing a different one
          if (subjectData.originalId && subjectData.originalId.toString() !== existingSubject._id.toString()) {
            const updateResult = await Content.updateMany(
              { subject: subjectData.originalId },
              { $set: { subject: existingSubject._id } }
            );
            if (updateResult.modifiedCount > 0) {
              results.contentUpdated += updateResult.modifiedCount;
              console.log(`   ↳ Updated ${updateResult.modifiedCount} content items to reference existing subject`);
            }
          }
          continue;
        }

        // Create new subject
        const newSubject = await Subject.create({
          name: subjectData.name,
          code: subjectData.code || null,
          classNumber: subjectData.classNumber || null,
          description: subjectData.description || null,
          board: 'ASLI_EXCLUSIVE_SCHOOLS',
          isActive: true,
          createdBy: 'super-admin'
        });

        console.log(`✅ Created subject: "${newSubject.name}" (Class ${newSubject.classNumber || 'N/A'})`);
        results.subjectsCreated++;

        // Update all content that was referencing the old subject ID (if any) to point to new subject
        if (subjectData.originalId) {
          const updateResult = await Content.updateMany(
            { subject: subjectData.originalId },
            { $set: { subject: newSubject._id } }
          );
          if (updateResult.modifiedCount > 0) {
            results.contentUpdated += updateResult.modifiedCount;
            console.log(`   ↳ Updated ${updateResult.modifiedCount} content items to reference new subject`);
          }
        } else {
          // If no original ID, find content by subject name and update
          // This handles cases where subject reference is broken
          const updateResult = await Content.updateMany(
            { 
              $or: [
                { 'subject.name': subjectData.name },
                { subject: null }
              ],
              classNumber: subjectData.classNumber || null
            },
            { $set: { subject: newSubject._id } }
          );
          if (updateResult.modifiedCount > 0) {
            results.contentUpdated += updateResult.modifiedCount;
            console.log(`   ↳ Updated ${updateResult.modifiedCount} content items to reference new subject`);
          }
        }

      } catch (error) {
        console.error(`❌ Error processing subject "${subjectData.name}":`, error.message);
        results.errors.push({
          subject: subjectData.name,
          error: error.message
        });
      }
    }

    console.log(`✅ Subject import completed!`);
    console.log(`   Created: ${results.subjectsCreated}`);
    console.log(`   Skipped: ${results.subjectsSkipped}`);
    console.log(`   Content Updated: ${results.contentUpdated}`);
    if (results.errors.length > 0) {
      console.log(`   Errors: ${results.errors.length}`);
    }
    
    res.json({
      success: true,
      message: 'Subjects imported from content successfully',
      results
    });
  } catch (error) {
    console.error('❌ Import subjects error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to import subjects from content', 
      error: error.message 
    });
  }
};

// Remove duplicate content and subjects
export const removeDuplicates = async (req, res) => {
  try {
    console.log('🔄 Starting duplicate removal for content and subjects...');
    
    let results = {
      contentRemoved: 0,
      subjectsRemoved: 0,
      contentKept: 0,
      subjectsKept: 0
    };

    // ===== DEDUPLICATE CONTENT =====
    // Group content by: title, type, subject, classNumber, topic
    // Keep the one with most views/downloads or most recent
    const allContent = await Content.find({ isActive: true })
      .populate('subject', 'name')
      .sort({ createdAt: -1 });

    const contentGroups = new Map();
    
    for (const content of allContent) {
      // Create a unique key based on identifying fields
      const key = `${content.title?.toLowerCase().trim()}_${content.type}_${content.subject?._id}_${content.classNumber || 'none'}_${content.topic || 'none'}`;
      
      if (!contentGroups.has(key)) {
        contentGroups.set(key, []);
      }
      contentGroups.get(key).push(content);
    }

    // For each group with duplicates, keep one and delete the rest
    for (const [key, contents] of contentGroups.entries()) {
      if (contents.length > 1) {
        // Sort by: views + downloadCount (desc), then createdAt (desc)
        contents.sort((a, b) => {
          const scoreA = (a.views || 0) + (a.downloadCount || 0);
          const scoreB = (b.views || 0) + (b.downloadCount || 0);
          if (scoreB !== scoreA) return scoreB - scoreA;
          return new Date(b.createdAt) - new Date(a.createdAt);
        });

        // Keep the first one (best score/most recent)
        const toKeep = contents[0];
        const toDelete = contents.slice(1);

        // Delete duplicates
        const idsToDelete = toDelete.map(c => c._id);
        await Content.deleteMany({ _id: { $in: idsToDelete } });
        
        results.contentRemoved += toDelete.length;
        results.contentKept += 1;
        
        console.log(`✅ Content "${toKeep.title}": Kept 1, Removed ${toDelete.length} duplicates`);
      } else {
        results.contentKept += 1;
      }
    }

    // ===== DEDUPLICATE SUBJECTS =====
    // Group subjects by: name, classNumber
    // Keep the one with most content or most recent
    const allSubjects = await Subject.find({ isActive: true })
      .sort({ createdAt: -1 });

    const subjectGroups = new Map();
    
    for (const subject of allSubjects) {
      // Create a unique key based on name and classNumber
      const key = `${subject.name?.toLowerCase().trim()}_${subject.classNumber || 'none'}`;
      
      if (!subjectGroups.has(key)) {
        subjectGroups.set(key, []);
      }
      subjectGroups.get(key).push(subject);
    }

    // For each group with duplicates, keep one and delete the rest
    for (const [key, subjects] of subjectGroups.entries()) {
      if (subjects.length > 1) {
        // Count content for each subject
        const subjectsWithCounts = await Promise.all(
          subjects.map(async (subject) => {
            const contentCount = await Content.countDocuments({ subject: subject._id });
            return { subject, contentCount };
          })
        );

        // Sort by: contentCount (desc), then createdAt (desc)
        subjectsWithCounts.sort((a, b) => {
          if (b.contentCount !== a.contentCount) return b.contentCount - a.contentCount;
          return new Date(b.subject.createdAt) - new Date(a.subject.createdAt);
        });

        // Keep the first one (most content/most recent)
        const toKeep = subjectsWithCounts[0].subject;
        const toDelete = subjectsWithCounts.slice(1).map(s => s.subject);

        // Before deleting, update all content referencing deleted subjects to point to the kept subject
        const idsToDelete = toDelete.map(s => s._id);
        await Content.updateMany(
          { subject: { $in: idsToDelete } },
          { $set: { subject: toKeep._id } }
        );

        // Now delete duplicate subjects
        await Subject.deleteMany({ _id: { $in: idsToDelete } });
        
        results.subjectsRemoved += toDelete.length;
        results.subjectsKept += 1;
        
        console.log(`✅ Subject "${toKeep.name}": Kept 1, Removed ${toDelete.length} duplicates, Migrated ${toDelete.length} content items`);
      } else {
        results.subjectsKept += 1;
      }
    }

    const totalRemoved = results.contentRemoved + results.subjectsRemoved;
    
    console.log(`✅ Deduplication completed!`);
    console.log(`   Content: Kept ${results.contentKept}, Removed ${results.contentRemoved} duplicates`);
    console.log(`   Subjects: Kept ${results.subjectsKept}, Removed ${results.subjectsRemoved} duplicates`);
    
    res.json({
      success: true,
      message: 'Duplicates removed successfully',
      results,
      totalRemoved
    });
  } catch (error) {
    console.error('❌ Deduplication error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to remove duplicates',
      error: error.message
    });
  }
};

// Delete all subjects that don't belong to ASLI_EXCLUSIVE_SCHOOLS or are inactive
export const deleteRemainingSubjects = async (req, res) => {
  try {
    console.log('🔄 Starting cleanup of remaining subjects...');
    
    // Delete subjects that:
    // 1. Don't have board = 'ASLI_EXCLUSIVE_SCHOOLS'
    // 2. OR are inactive
    const subjectsToDelete = await Subject.find({
      $or: [
        { board: { $ne: 'ASLI_EXCLUSIVE_SCHOOLS' } },
        { isActive: false }
      ]
    });

    console.log(`📋 Found ${subjectsToDelete.length} subjects to delete`);

    let deletedCount = 0;
    let contentUpdated = 0;

    for (const subject of subjectsToDelete) {
      try {
        // Find a replacement subject with the same name and classNumber but correct board
        const replacementSubject = await Subject.findOne({
          name: subject.name,
          classNumber: subject.classNumber || null,
          board: 'ASLI_EXCLUSIVE_SCHOOLS',
          isActive: true
        });

        // If replacement exists, update content to point to it
        if (replacementSubject) {
          const updateResult = await Content.updateMany(
            { subject: subject._id },
            { $set: { subject: replacementSubject._id } }
          );
          contentUpdated += updateResult.modifiedCount;
          console.log(`   ↳ Updated ${updateResult.modifiedCount} content items to reference replacement subject: ${replacementSubject.name}`);
        } else {
          // If no replacement, set content subject to null or keep it (depending on your preference)
          // For now, we'll just delete the subject and leave content without subject reference
          console.log(`   ⚠️  No replacement found for subject "${subject.name}", content will lose subject reference`);
        }

        // Delete the subject
        await Subject.findByIdAndDelete(subject._id);
        deletedCount++;
        console.log(`   ✅ Deleted subject: "${subject.name}" (Class ${subject.classNumber || 'N/A'}, Board: ${subject.board || 'N/A'})`);
      } catch (error) {
        console.error(`   ❌ Error deleting subject "${subject.name}":`, error.message);
      }
    }

    console.log(`✅ Cleanup completed! Deleted ${deletedCount} subjects, updated ${contentUpdated} content items`);

    res.json({
      success: true,
      message: `Deleted ${deletedCount} remaining subjects. Updated ${contentUpdated} content items.`,
      results: {
        deletedCount,
        contentUpdated
      }
    });
  } catch (error) {
    console.error('❌ Delete remaining subjects error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete remaining subjects',
      error: error.message
    });
  }
};

// Create New User (Global)
export const createUser = async (req, res) => {
  try {
    const { name, email, role, details, assignedAdmin } = req.body;
    
    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User already exists' });
    }
    
    // Create new user
    const hashedPassword = await bcrypt.hash('password123', 10); // Default password
    const newUser = new User({
      fullName: name,
      email,
      password: hashedPassword,
      role: role,
      details: details,
      assignedAdmin: assignedAdmin || null,
      isActive: true
    });
    
    await newUser.save();
    
    res.json({
      success: true,
      message: 'User created successfully',
      data: {
        id: newUser._id,
        name: newUser.fullName,
        email: newUser.email,
        role: newUser.role,
        details: newUser.details,
        assignedAdmin: newUser.assignedAdmin,
        status: 'Active',
        joinDate: newUser.createdAt
      }
    });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ success: false, message: 'Failed to create user' });
  }
};

// Get All Teachers (Global view)
export const getAllTeachers = async (req, res) => {
  try {
    const teachers = await Teacher.find()
      .populate('subjects', 'name')
      .populate('adminId', 'fullName email')
      .select('-password')
      .sort({ createdAt: -1 });
    
    res.json({
      success: true,
      data: teachers
    });
  } catch (error) {
    console.error('Get teachers error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch teachers' });
  }
};

// Create New Teacher (Global)
export const createTeacher = async (req, res) => {
  try {
    const { email, password, fullName, phone, department, qualifications, subjects, adminId, username: rawUsername } = req.body;
    const { normalizeLoginId, normalizeOptionalContactEmail, buildAccountLookupFilter, ensureTeacherContactEmailIndex } = await import(
      '../utils/loginIdentity.js',
    );
    const username = normalizeLoginId(rawUsername);
    const contactEmail = normalizeOptionalContactEmail(email);

    if (!contactEmail) {
      await ensureTeacherContactEmailIndex(Teacher);
    }

    const lookup = buildAccountLookupFilter(username);
    const existingTeacher = lookup ? await Teacher.findOne(lookup) : null;
    if (existingTeacher) {
      return res.status(400).json({ success: false, message: 'Teacher with this username already exists' });
    }
    if (contactEmail) {
      const emailTaken = await Teacher.findOne({ email: contactEmail });
      if (emailTaken) {
        return res.status(400).json({ success: false, message: 'A teacher with this contact email already exists' });
      }
    }
    
    // Verify admin exists
    if (adminId) {
      const admin = await User.findById(adminId);
      if (!admin || admin.role !== 'admin') {
        return res.status(400).json({ success: false, message: 'Invalid admin ID' });
      }
    }
    
    // Create new teacher
    const hashedPassword = await bcrypt.hash(password || 'Password123', 12);
    const newTeacher = new Teacher({
      username,
      ...(contactEmail ? { email: contactEmail } : {}),
      password: hashedPassword,
      fullName,
      phone: phone || '',
      department: department || '',
      qualifications: qualifications || '',
      subjects: subjects || [],
      role: 'teacher',
      isActive: true,
      adminId: adminId || null,
    });
    
    await newTeacher.save();
    
    res.json({
      success: true,
      message: 'Teacher created successfully',
      data: {
        id: newTeacher._id,
        email: newTeacher.email,
        fullName: newTeacher.fullName,
        phone: newTeacher.phone,
        department: newTeacher.department,
        qualifications: newTeacher.qualifications,
        subjects: newTeacher.subjects,
        adminId: newTeacher.adminId,
        isActive: newTeacher.isActive
      }
    });
  } catch (error) {
    console.error('Create teacher error:', error);
    res.status(500).json({ success: false, message: 'Failed to create teacher' });
  }
};

// Get All Courses/Videos (Global view)
export const getAllCourses = async (req, res) => {
  try {
    const courses = await Video.find()
      .populate('createdBy', 'fullName')
      .populate('adminId', 'fullName email')
      .sort({ createdAt: -1 });
    
    res.json({
      success: true,
      data: courses
    });
  } catch (error) {
    console.error('Get courses error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch courses' });
  }
};

// Create New Course (Global)
export const createCourse = async (req, res) => {
  try {
    const { title, subject, grade, board, teacherId, adminId } = req.body;
    
    // Find teacher
    let teacherQuery = { _id: teacherId };
    if (adminId) {
      teacherQuery.adminId = adminId;
    }
    const teacher = await Teacher.findOne(teacherQuery);
    
    if (!teacher) {
      return res.status(400).json({ success: false, message: 'Teacher not found' });
    }
    
    const newCourse = new Video({
      title: title,
      subject: subject,
      grade: grade,
      board: board,
      teacher: teacherId,
      createdBy: teacherId,
      description: `${subject} course for ${grade} - ${board}`,
      isPublished: true,
      adminId: adminId || teacher.adminId
    });
    
    await newCourse.save();
    
    res.json({
      success: true,
      message: 'Course created successfully',
      data: {
        id: newCourse._id,
        title: newCourse.title,
        subject: newCourse.subject,
        grade: newCourse.grade,
        board: newCourse.board,
        teacher: teacher.fullName,
        adminId: newCourse.adminId,
        status: 'Published',
        created: newCourse.createdAt
      }
    });
  } catch (error) {
    console.error('Create course error:', error);
    res.status(500).json({ success: false, message: 'Failed to create course' });
  }
};

// Get Real-time Analytics with Top Scorers and Low-performing Admins
export const getRealTimeAnalytics = async (req, res) => {
  try {
    // Get all exam results with populated user and exam data, plus the two
    // trailing count queries, all in parallel instead of sequentially.
    const [allResults, totalStudents, totalExams] = await Promise.all([
      ExamResult.find({})
        .populate('userId', 'fullName email')
        .populate('examId', 'title examType')
        .populate('adminId', 'fullName email')
        .sort({ completedAt: -1 })
        .limit(1000) // Limit for performance
        .lean(),
      User.countDocuments({ role: 'student' }),
      Exam.countDocuments(),
    ]);

    // Get top scorers per exam
    const examTopScorers = {};
    allResults.forEach(result => {
      const examId = result.examId?._id?.toString() || result.examId?.toString();
      const examTitle = result.examId?.title || result.examTitle || 'Unknown Exam';
      
      if (!examTopScorers[examId]) {
        examTopScorers[examId] = {
          examId,
          examTitle,
          topScorers: []
        };
      }
      
      examTopScorers[examId].topScorers.push({
        studentName: result.userId?.fullName || 'Unknown',
        studentEmail: result.userId?.email || 'unknown@email.com',
        marks: result.obtainedMarks,
        totalMarks: result.totalMarks,
        percentage: result.percentage,
        completedAt: result.completedAt
      });
    });
    
    // Sort top scorers for each exam and get top 5
    Object.keys(examTopScorers).forEach(examId => {
      examTopScorers[examId].topScorers.sort((a, b) => b.percentage - a.percentage);
      examTopScorers[examId].topScorers = examTopScorers[examId].topScorers.slice(0, 5);
    });
    
    // Get admin performance metrics
    const adminPerformance = {};
    allResults.forEach(result => {
      const adminId = result.adminId?._id?.toString() || result.adminId?.toString();
      if (!adminId) return;
      
      if (!adminPerformance[adminId]) {
        adminPerformance[adminId] = {
          adminId,
          adminName: result.adminId?.fullName || result.adminId?.email || 'Unknown Admin',
          adminEmail: result.adminId?.email || 'unknown@email.com',
          totalStudents: new Set(),
          totalExams: 0,
          totalMarksObtained: 0,
          totalMarksPossible: 0,
          studentResults: []
        };
      }
      
      const admin = adminPerformance[adminId];
      admin.totalExams += 1;
      admin.totalMarksObtained += result.obtainedMarks;
      admin.totalMarksPossible += result.totalMarks;
      
      if (result.userId?._id) {
        admin.totalStudents.add(result.userId._id.toString());
      }
      
      admin.studentResults.push({
        studentName: result.userId?.fullName || 'Unknown',
        percentage: result.percentage,
        marks: result.obtainedMarks,
        totalMarks: result.totalMarks
      });
    });
    
    // Calculate average performance per admin
    const adminAnalytics = Object.values(adminPerformance).map(admin => {
      const avgPercentage = admin.totalMarksPossible > 0 
        ? (admin.totalMarksObtained / admin.totalMarksPossible) * 100 
        : 0;
      
      // Calculate average student performance
      const avgStudentPerformance = admin.studentResults.length > 0
        ? admin.studentResults.reduce((sum, r) => sum + r.percentage, 0) / admin.studentResults.length
        : 0;
      
      return {
        adminId: admin.adminId,
        adminName: admin.adminName,
        adminEmail: admin.adminEmail,
        totalStudents: admin.totalStudents.size,
        totalExams: admin.totalExams,
        averageScore: avgPercentage.toFixed(1),
        averageStudentPerformance: avgStudentPerformance.toFixed(1),
        totalMarksObtained: admin.totalMarksObtained,
        totalMarksPossible: admin.totalMarksPossible
      };
    });
    
    // Identify low-performing admins (below 50% average)
    const lowPerformingAdmins = adminAnalytics
      .filter(admin => parseFloat(admin.averageScore) < 50)
      .sort((a, b) => parseFloat(a.averageScore) - parseFloat(b.averageScore));
    
    // Get overall analytics
    const overallAverage = allResults.length > 0
      ? allResults.reduce((sum, r) => sum + r.percentage, 0) / allResults.length
      : 0;
    
    res.json({
      success: true,
      data: {
        topScorersByExam: Object.values(examTopScorers),
        lowPerformingAdmins,
        adminAnalytics,
        overallMetrics: {
          totalStudents,
          totalExams,
          totalExamResults: allResults.length,
          overallAverage: overallAverage.toFixed(1)
        },
        recentActivity: allResults.slice(0, 10).map(result => ({
          examTitle: result.examId?.title || result.examTitle,
          studentName: result.userId?.fullName || 'Unknown',
          score: result.percentage.toFixed(1),
          completedAt: result.completedAt
        }))
      }
    });
  } catch (error) {
    console.error('Real-time analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch real-time analytics' });
  }
};

// Get Analytics (Global view)
export const getAnalytics = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalTeachers = await Teacher.countDocuments();
    const totalVideos = await Video.countDocuments();
    const totalAdmins = await School.countDocuments({});
    
    // Calculate daily active users (mock data)
    const dailyActive = Math.floor(totalUsers * 0.1);
    const weeklyActive = Math.floor(totalUsers * 0.3);
    const monthlyActive = Math.floor(totalUsers * 0.7);
    
    res.json({
      success: true,
      data: {
        dailyActive,
        weeklyActive,
        monthlyActive,
        avgSessionTime: "24m 35s",
        completionRate: 76,
        revenueGrowth: 23.5,
        userGrowth: 18.2,
        courseEngagement: 89,
        totalUsers,
        totalTeachers,
        totalVideos,
        totalAdmins
      }
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch analytics' });
  }
};

// Get billing: Razorpay payments + subscriptions (requires RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)
export const getSubscriptions = async (req, res) => {
  try {
    const configured = isRazorpayConfigured();
    let payments = [];
    let subscriptions = [];
    let razorpayError = null;

    if (configured) {
      try {
        [payments, subscriptions] = await Promise.all([
          fetchRazorpayPayments(50),
          fetchRazorpaySubscriptions(50),
        ]);
      } catch (err) {
        const msg =
          err.response?.data?.error?.description ||
          err.response?.data?.message ||
          err.message ||
          'Razorpay request failed';
        console.error('Razorpay billing fetch:', msg, err.response?.data);
        razorpayError = msg;
      }
    }

    const capturedAmount = payments
      .filter((p) => p.status === 'captured')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const summary = {
      paymentsListed: payments.length,
      subscriptionsListed: subscriptions.length,
      capturedAmountInr: Math.round(capturedAmount * 100) / 100,
      activeSubscriptions: subscriptions.filter((s) =>
        ['active', 'authenticated'].includes(String(s.status || '').toLowerCase())
      ).length,
    };

    res.json({
      success: true,
      data: {
        razorpayConfigured: configured,
        razorpayError,
        summary,
        payments,
        subscriptions,
      },
    });
  } catch (error) {
    console.error('Subscriptions / billing error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch billing data' });
  }
};

// AI student risk analysis removed
export const analyzeStudentRiskSuperAdmin = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

export const downloadAndSendRiskAnalysisPDF = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

export const downloadRiskAnalysisPDF = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

// Export Data (Global)
export const exportData = async (req, res) => {
  try {
    const users = await User.find().select('-password').populate('assignedAdmin', 'fullName email');
    const videos = await Video.find().populate('adminId', 'fullName email');
    const teachers = await Teacher.find().populate('adminId', 'fullName email');
    const assessments = await Assessment.find().populate('adminId', 'fullName email');
    
    const exportData = {
      users: users,
      videos: videos,
      teachers: teachers,
      assessments: assessments,
      exportDate: new Date().toISOString()
    };
    
    res.json({
      success: true,
      data: exportData
    });
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ success: false, message: 'Failed to export data' });
  }
};


