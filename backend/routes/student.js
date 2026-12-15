import { requireStudentAssignedContent } from '../middleware/studentProductAccess.js';
import { filterContentForStudentAssignments, studentExclusiveContentBoards } from '../utils/studentAssignedContent.js';
import express from 'express';
import fs from 'fs';
import http from 'http';
import https from 'https';
import { Readable } from 'stream';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Video from '../models/Video.js';
import Assessment from '../models/Assessment.js';
import Exam from '../models/Exam.js';
import School from '../models/School.js';
import Question from '../models/Question.js';
import Teacher from '../models/Teacher.js';
import Subject from '../models/Subject.js';
import Content from '../models/Content.js';
import StudentRemark from '../models/StudentRemark.js';
import TeacherWorkDiary from '../models/TeacherWorkDiary.js';
import RiskAnalysisReport from '../models/RiskAnalysisReport.js';
import { verifyToken } from '../middleware/auth.js';
import { requireSchoolOmrAccess } from '../middleware/omrSchoolAccess.js';
import { noStoreJson } from '../middleware/noCache.js';
import { listLicensedPathTopicFoldersHandler } from '../controllers/pathTopicFolderController.js';
import {
  getStudentExamRanking,
  getAllStudentRankings
} from '../controllers/studentRankingController.js';
import { listStudentOmrResults, listStudentOmrAssessments, getStudentOmrLeaderboard } from '../controllers/omrController.js';
import {
  advancedAnalyticsMockData,
  buildPerQuestionAttemptAnalytics,
  enrichQuestionAnalyticsFromExamQuestions,
  generateAdvancedAnalytics,
} from '../utils/advancedExamAnalytics.js';
import { normalizeSchoolBoard, resolveUserDisplayBoard } from '../constants/boards.js';
import { dedupeExamResultRows } from '../utils/dedupe-exam-results.js';
import Product from '../models/Product.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import { normalizeProductCode } from '../constants/products.js';
import { getStudentProductAssignments, studentHasProductAccess } from '../services/studentAssignments.js';
import { studentMatchesExamAudience } from '../utils/examAudience.js';
import {
  examMatchesStudentAssignedClass,
  resolveStudentClassNumber,
} from '../utils/studentClassContent.js';
import {
  resolveSubjectContentIds,
  resolveSubjectContentIdsMany,
  subjectIdAllowedWithSiblings,
  resolveExamQuestionSubjectKey,
} from '../utils/resolveSubjectContentIds.js';
import ottRoutes from './ott.js';
import { listStudentPeriods } from '../controllers/periodController.js';

const router = express.Router();

// iframe / window.open GETs cannot send Authorization. Allow JWT via ?token= for proxy routes only.
router.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const pathOnly = (req.originalUrl || req.url || '').split('?')[0].replace(/\/+$/, '') || '';
  const isProxyRoute =
    pathOnly.endsWith('/content-preview') || pathOnly.endsWith('/content-download');
  if (!isProxyRoute) return next();
  const hdr = req.headers.authorization || req.get('Authorization');
  const raw = req.query.token;
  const tokenFromQuery =
    typeof raw === 'string' ? raw : Array.isArray(raw) && typeof raw[0] === 'string' ? raw[0] : '';
  if (!hdr && tokenFromQuery) {
    req.headers.authorization = `Bearer ${tokenFromQuery}`;
  }
  next();
});

// Apply authentication middleware to all routes
router.use(verifyToken);
router.use(requireStudentAssignedContent);

async function requireProfileCompleted(req, res, next) {
  const pathOnly = (req.path || '').replace(/\/+$/, '') || '';
  if (pathOnly === '/complete-profile') return next();
  try {
    const user = await User.findById(req.userId).select('role firstLogin profileCompleted').lean();
    if (
      user?.role === 'student' &&
      user.firstLogin === true &&
      user.profileCompleted !== true
    ) {
      return res.status(403).json({
        success: false,
        code: 'PROFILE_INCOMPLETE',
        message: 'Complete your profile before accessing this feature.',
      });
    }
    return next();
  } catch (error) {
    console.error('requireProfileCompleted error:', error);
    return res.status(500).json({ success: false, message: 'Profile check failed' });
  }
}

router.put('/complete-profile', async (req, res) => {
  try {
    const userId = req.userId;
    const {
      fullName,
      username: rawUsername,
      password,
      confirmPassword,
      profilePhoto,
      email,
      phone,
      parentPhone,
    } = req.body || {};

    const user = await User.findById(userId);
    if (!user || user.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Student account required' });
    }

    const name = String(fullName || '').trim();
    const { normalizeLoginId } = await import('../utils/loginIdentity.js');
    const { isUsernameAvailable } = await import('../utils/usernamePolicy.js');
    const { normalizeOptionalContactEmail } = await import('../utils/loginIdentity.js');
    const { normalizePhoneTenDigits } = await import('../services/schoolService.js');
    const { logStudentAccountAudit } = await import('../services/studentLoginGenerator.js');
    const bcrypt = (await import('bcryptjs')).default;

    if (!name) {
      return res.status(400).json({ success: false, message: 'Full name is required' });
    }

    const existingUsername = String(user.username || '').trim();
    const username = existingUsername
      ? normalizeLoginId(existingUsername)
      : normalizeLoginId(rawUsername);
    if (!username) {
      return res.status(400).json({ success: false, message: 'Username is required' });
    }
    if (!existingUsername) {
      const usernameCheck = await isUsernameAvailable(username, { excludeUserId: userId });
      if (!usernameCheck.available) {
        return res.status(400).json({ success: false, message: usernameCheck.reason || 'Username not available' });
      }
    }

    const pwd = String(password || '');
    const confirm = String(confirmPassword || '');
    if (pwd !== confirm) {
      return res.status(400).json({ success: false, message: 'Passwords do not match' });
    }
    if (pwd.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    const contactEmail = normalizeOptionalContactEmail(email);
    if (contactEmail) {
      const emailTaken = await User.findOne({
        email: contactEmail,
        _id: { $ne: userId },
      }).select('_id');
      if (emailTaken) {
        return res.status(400).json({ success: false, message: 'Email is already in use' });
      }
    }

    user.fullName = name;
    user.username = username;
    user.password = await bcrypt.hash(pwd, 12);
    user.firstLogin = false;
    user.profileCompleted = true;
    user.temporaryPassword = false;
    user.profileCompletedAt = new Date();
    user.passwordChangedAt = new Date();
    if (profilePhoto !== undefined) user.profilePhoto = String(profilePhoto || '');
    if (email !== undefined) user.email = contactEmail;
    if (phone !== undefined) user.phone = normalizePhoneTenDigits(phone);
    if (parentPhone !== undefined) user.parentPhone = normalizePhoneTenDigits(parentPhone);

    await user.save();

    await logStudentAccountAudit({
      action: 'PROFILE_COMPLETED',
      actorId: userId,
      actorRole: 'student',
      schoolAdminId: user.assignedAdmin,
      studentId: userId,
      metadata: { username },
    });
    await logStudentAccountAudit({
      action: 'PASSWORD_CHANGED',
      actorId: userId,
      actorRole: 'student',
      schoolAdminId: user.assignedAdmin,
      studentId: userId,
      metadata: { source: 'complete-profile' },
    });

    const safeUser = user.toObject();
    delete safeUser.password;

    return res.json({
      success: true,
      message: 'Profile completed successfully',
      user: {
        id: String(user._id),
        _id: String(user._id),
        username: user.username,
        email: user.email || '',
        fullName: user.fullName,
        role: user.role,
        firstLogin: false,
        profileCompleted: true,
        temporaryPassword: false,
        profilePhoto: user.profilePhoto || '',
        phone: user.phone || '',
        parentPhone: user.parentPhone || '',
      },
    });
  } catch (error) {
    console.error('complete-profile error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to complete profile' });
  }
});

router.use(requireProfileCompleted);

// Keep the legacy content endpoint under the same per-student scope as the dashboard.
router.get('/content', async (req, res, next) => {
  try {
    const { buildStudentDashboardBootstrap } = await import('../services/student-dashboard-bootstrap.js');
    const data = await buildStudentDashboardBootstrap(req.userId);
    if (!data.ok) return res.status(data.status || 404).json({ success: false, message: data.message });
    const unique = (rows) => [...new Map(rows.map((r) => [String(r._id || r.id), r])).values()];
    const videos = unique(data.subjects.flatMap((s) => s.videos || []));
    const assessments = unique(data.subjects.flatMap((s) => s.assessments || []));
    res.json({ success: true, videos, assessments, totalVideos: videos.length, totalAssessments: assessments.length });
  } catch (error) { next(error); }
});

router.get('/path-topic-folders', noStoreJson, listLicensedPathTopicFoldersHandler);
router.get('/periods', listStudentPeriods);
router.use('/ott', ottRoutes);

// Combined dashboard payload (one round trip — user, subjects, content, quizzes)
router.get('/dashboard-bootstrap', async (req, res) => {
  try {
    const { buildStudentDashboardBootstrap } = await import(
      '../services/student-dashboard-bootstrap.js'
    );
    const payload = await buildStudentDashboardBootstrap(req.userId);
    if (!payload.ok) {
      return res.status(payload.status || 500).json({
        success: false,
        message: payload.message || 'Failed to load dashboard',
      });
    }
    return res.json({
      success: true,
      user: payload.user,
      subjects: payload.subjects,
      previewVideos: payload.previewVideos || [],
      contents: payload.contents,
      contentTypeCounts: payload.contentTypeCounts,
      quizzes: payload.quizzes,
      stats: payload.stats,
      studyStreak: payload.studyStreak,
      productScope: payload.productScope,
      studentClassNumber: payload.studentClassNumber,
    });
  } catch (error) {
    console.error('dashboard-bootstrap error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load dashboard data' });
  }
});

function isPdfProxyPath(req) {
  const pathOnly = (req.originalUrl || req.url || '').split('?')[0].replace(/\/+$/, '') || '';
  return pathOnly.endsWith('/content-preview') || pathOnly.endsWith('/content-download');
}

const PDF_PROXY_ROLES = ['student', 'admin', 'super-admin', 'teacher'];

// Middleware to validate userId is a valid ObjectId and user is a student
router.use((req, res, next) => {
  if (!req.userId) {
    return res.status(401).json({
      success: false,
      message: 'User ID not found. Please log in again.'
    });
  }

  // PDF proxy is used by super-admin content studio, admins, teachers, and students.
  // Super-admin IDs are not Mongo ObjectIds — do not apply student-only checks here.
  if (isPdfProxyPath(req)) {
    const role = req.user?.role;
    if (!role || !PDF_PROXY_ROLES.includes(role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }
    if (role === 'student' && !mongoose.Types.ObjectId.isValid(req.userId)) {
      console.error('❌ Invalid student userId for PDF proxy:', req.userId);
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID format. Please log in again.',
      });
    }
    return next();
  }

  // Check if userId is a valid MongoDB ObjectId
  if (!mongoose.Types.ObjectId.isValid(req.userId)) {
    console.error('❌ Invalid userId format:', req.userId, 'Type:', typeof req.userId);
    return res.status(400).json({
      success: false,
      message: 'Invalid user ID format. Please log in again.'
    });
  }

  // Verify user is a student
  if (req.user && req.user.role !== 'student') {
    console.error('❌ Non-student trying to access student routes:', req.user.role);
    return res.status(403).json({
      success: false,
      message: 'Access denied. Student privileges required.'
    });
  }

  next();
});

function escapeRegexClassSuffix(classNum) {
  return String(classNum).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function plainSubjectName(name) {
  if (!name || typeof name !== 'string') return '';
  const m = name.match(/^(.+?)_\d+$/);
  return m ? m[1] : name;
}

function normalizeTopicLabel(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[“”"'`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function subjectSlugMatches(docSubjectPlain, rowSubject) {
  const plain = plainSubjectName(docSubjectPlain || '').toLowerCase().trim();
  const row = String(rowSubject || '').toLowerCase().trim();
  if (!row) return true;
  if (!plain) return false;
  const aliases = {
    maths: ['maths', 'math', 'mathematics'],
    physics: ['physics'],
    chemistry: ['chemistry', 'chem'],
    biology: ['biology', 'bio'],
  };
  const rowAliases = aliases[row] || [row];
  return rowAliases.some((a) => plain.includes(a) || a.includes(plain));
}

function topicFuzzyMatch(haystack, needle) {
  const h = normalizeTopicLabel(haystack);
  const n = normalizeTopicLabel(needle);
  if (!h || !n) return false;
  if (h.includes(n) || n.includes(h)) return true;
  const hTokens = h.split(' ').filter((t) => t.length > 2);
  const nTokens = n.split(' ').filter((t) => t.length > 2);
  if (nTokens.length === 0) return false;
  let hits = 0;
  for (const t of nTokens) {
    if (hTokens.some((ht) => ht === t || ht.includes(t) || t.includes(ht))) hits += 1;
  }
  const need = nTokens.length >= 3 ? 2 : 1;
  return hits >= need;
}

/** topicRows query: "maths|Probability,physics|Motion and Kinematics" */
function parseWeakTopicRowsFromQuery(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((part) => {
      const piece = String(part || '').trim();
      if (!piece) return null;
      if (piece.includes('|')) {
        const pipe = piece.indexOf('|');
        return {
          subject: String(piece.slice(0, pipe)).toLowerCase().trim(),
          topic: String(piece.slice(pipe + 1)).trim(),
        };
      }
      return { subject: '', topic: piece };
    })
    .filter((r) => r && r.topic);
}

/** Populated Class with assignedSubjects, or lookup by student.classNumber + admin. */
async function resolveStudentClassDoc(student) {
  const Class = (await import('../models/Class.js')).default;
  if (student.assignedClass) {
    if (typeof student.assignedClass === 'object' && student.assignedClass._id) {
      if (student.assignedClass.assignedSubjects !== undefined) {
        return student.assignedClass;
      }
      return await Class.findById(student.assignedClass._id).populate('assignedSubjects');
    }
    return await Class.findById(student.assignedClass).populate('assignedSubjects');
  }
  const aid = student.assignedAdmin?._id || student.assignedAdmin;
  if (student.classNumber && student.classNumber !== 'Unassigned' && aid) {
    return await Class.findOne({
      classNumber: student.classNumber,
      assignedAdmin: aid,
      isActive: true,
    }).populate('assignedSubjects');
  }
  return null;
}

/**
 * Subject IDs for student: class.assignedSubjects, subject.classIds, student.assignedSubjects,
 * plus licensed catalog subjects for the school.
 */
async function resolveStudentSubjectIdsForLibrary(student, adminBoardRaw, studentClassDoc) {
  const { resolveStudentSubjectIdsForLibrary: resolveShared } = await import(
    '../utils/studentLibraryContents.js'
  );
  return resolveShared(student, studentClassDoc);
}

/** Active catalog subjects assigned to the student's class (not whole board). */
async function resolveStudentClassSubjects(student) {
  const studentClassDoc = await resolveStudentClassDoc(student);
  const adminBoard =
    student.assignedAdmin?.board ||
    (await User.findById(student.assignedAdmin).select('board').lean())?.board ||
    student.board;

  let librarySubjectIds = await resolveStudentSubjectIdsForLibrary(
    student,
    adminBoard,
    studentClassDoc
  );
  const { filterToActiveCatalogSubjectIds } = await import('../utils/activeCatalog.js');
  librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

  const subjects =
    librarySubjectIds.length === 0
      ? []
      : await Subject.find({
          _id: { $in: librarySubjectIds },
          isActive: true,
          name: { $not: /__deleted__/ },
        })
          .sort({ name: 1 })
          .lean();

  const { resolveStudentClassNumber, filterContentsForStudentClass } = await import(
    '../utils/studentClassContent.js'
  );

  return {
    subjects,
    librarySubjectIds,
    studentClassDoc,
    studentClassNumber: resolveStudentClassNumber(student, studentClassDoc),
    adminBoard,
    filterContentsForStudentClass,
  };
}

/** Curriculum board for sibling subject/content lookup (not ASLI_EXCLUSIVE_SCHOOLS hub code). */
function resolveStudentContentBoard(student, adminBoard) {
  const display = resolveUserDisplayBoard(student, student?.assignedAdmin);
  if (display && String(display).toUpperCase() !== 'ASLI_EXCLUSIVE_SCHOOLS') {
    return String(display).toUpperCase();
  }
  const raw = adminBoard ? String(adminBoard).toUpperCase() : '';
  if (raw && raw !== 'ASLI_EXCLUSIVE_SCHOOLS') return raw;
  return 'CBSE';
}

// Get student's assigned admin and filter content accordingly
const getStudentAdminId = async (req, res, next) => {
  try {
    const student = await User.findById(req.userId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    
    if (!student.assignedAdmin) {
      return res.status(403).json({ 
        success: false, 
        message: 'Student not assigned to any admin' 
      });
    }
    
    req.studentAdminId = student.assignedAdmin;
    next();
  } catch (error) {
    console.error('Error getting student admin:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

// Get student's videos - filtered by assigned subjects and teachers teaching those subjects
router.get('/videos', async (req, res) => {
  try {
    const { subject } = req.query;
    
    
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board')
      .populate('assignedClass', 'classNumber section assignedSubjects');

    console.log('📚 Student videos request - Student:', {
      id: student?._id?.toString(),
      email: student?.email,
      role: student?.role,
      board: student?.board || (student?.assignedAdmin?.board),
      classNumber: student?.assignedClass?.classNumber || student?.classNumber,
      requestedSubject: subject || 'none',
    });

    if (!student) {
      console.log('Student not found');
      return res.json({
        success: true,
        data: [],
        videos: [],
      });
    }

    const studentBoard = resolveStudentContentBoard(
      student,
      student.board || student.assignedAdmin?.board
    );

    if (!studentBoard) {
      return res.json({
        success: true,
        data: [],
        videos: [],
        message: 'No board assigned. Please contact your admin.',
      });
    }

    const {
      subjects: boardSubjects,
      librarySubjectIds,
      studentClassNumber,
      filterContentsForStudentClass,
    } = await resolveStudentClassSubjects(student);

    if (!studentClassNumber) {
      return res.json({
        success: true,
        data: [],
        videos: [],
        message:
          'No class assigned. Videos will appear once your administrator assigns you to a class.',
      });
    }

    if (boardSubjects.length === 0) {
      console.log('No subjects found for student class');
      return res.json({
        success: true,
        data: [],
        videos: [],
        message: 'No subjects available for your class yet. Ask your administrator to assign subjects.',
      });
    }

    const boardSubjectIds = boardSubjects.map((s) => s._id?.toString() || s._id.toString());

    // Find teachers assigned to the same admin who teach this class's subjects
    const teachers = await Teacher.find({
      adminId: student.assignedAdmin,
      subjects: { $in: boardSubjects.map(s => s._id) },
      isActive: true
    }).select('_id subjects').lean();
    
    const teacherIds = teachers.map(t => t._id);
    
    // Build a map of which teacher teaches which subject
    const teacherSubjectMap = new Map();
    teachers.forEach(teacher => {
      if (teacher.subjects && Array.isArray(teacher.subjects)) {
        teacher.subjects.forEach(subjId => {
          const subjIdStr = subjId.toString();
          if (boardSubjectIds.includes(subjIdStr)) {
            if (!teacherSubjectMap.has(subjIdStr)) {
              teacherSubjectMap.set(subjIdStr, []);
            }
            teacherSubjectMap.get(subjIdStr).push(teacher._id.toString());
          }
        });
      }
    });
    
    console.log(`Found ${teachers.length} teachers teaching ${boardSubjects.length} board subjects`);
    
    // Build query - show videos from teachers teaching board subjects
    // Note: Video.subjectId is a String, so we need to match it as a string
    let query = { 
      isPublished: true,
      isActive: true,
      createdBy: { $in: teacherIds },
      adminId: student.assignedAdmin
    };
    
    // Add subject filter if provided
    if (subject) {
      // Validate subject belongs to student's board
      const subjectObj = boardSubjects.find(s => 
        (s._id?.toString() === subject.toString()) || 
        (s._id.toString() === subject.toString())
      );
      
      if (!subjectObj) {
        return res.json({
          success: true,
          data: [],
          videos: [],
          message: 'This subject is not available for your board.'
        });
      }
      
      // Get teachers specifically assigned to this subject
      const subjectTeachers = teacherSubjectMap.get(subject.toString()) || [];
      if (subjectTeachers.length === 0) {
        console.log(`No teachers assigned to subject ${subject}`);
        return res.json({
          success: true,
          data: [],
          videos: [],
          message: 'No teacher assigned to this subject yet.'
        });
      }
      
      try {
        const boardUpper = studentBoard ? String(studentBoard).toUpperCase() : undefined;
        const resolvedSubjectIds = await resolveSubjectContentIds(subject, { board: boardUpper });
        const resolvedDocs = await Subject.find({ _id: { $in: resolvedSubjectIds } })
          .select('name')
          .lean();

        const subjectConditions = [];
        for (const oid of resolvedSubjectIds) {
          const idStr = oid.toString();
          subjectConditions.push({ subjectId: idStr });
          subjectConditions.push({ subjectId: oid });
        }
        for (const doc of resolvedDocs) {
          if (doc?.name) {
            subjectConditions.push({ subjectId: doc.name });
          }
        }

        console.log('Subject lookup for videos (sibling ids):', {
          subject,
          resolvedCount: resolvedSubjectIds.length,
        });
        
        // Add subject filter to query - only from teachers assigned to this subject
        query = {
          $and: [
            { isPublished: true },
            { isActive: true },
            { createdBy: { $in: subjectTeachers } },
            { adminId: student.assignedAdmin },
            { $or: subjectConditions }
          ]
        };
      } catch (err) {
        console.error('Error in video subject filter:', err);
        // Continue with basic query if subject filter fails
      }
    } else {
      // No subject filter - show all videos from teachers teaching board subjects
      // Only show content for subjects that have assigned teachers
      const subjectConditions = [];
      const validTeacherIds = [];
      
      boardSubjects.forEach(subj => {
        const subjIdStr = subj._id?.toString() || subj._id.toString();
        const teachersForSubject = teacherSubjectMap.get(subjIdStr);
        
        if (teachersForSubject && teachersForSubject.length > 0) {
          // This subject has assigned teachers, include it
          const conditions = [
            { subjectId: subjIdStr },
            { subjectId: subj._id.toString() }
          ];
          if (mongoose.Types.ObjectId.isValid(subjIdStr)) {
            const subjectObjId = new mongoose.Types.ObjectId(subjIdStr);
            conditions.push({ subjectId: subjectObjId.toString() });
          }
          subjectConditions.push(...conditions);
          validTeacherIds.push(...teachersForSubject);
        }
      });
      
      if (subjectConditions.length > 0 && validTeacherIds.length > 0) {
        query = {
          $and: [
            { isPublished: true },
            { isActive: true },
            { createdBy: { $in: [...new Set(validTeacherIds)] } },
            { adminId: student.assignedAdmin },
            { $or: subjectConditions }
          ]
        };
      } else {
        // No content available - subjects exist but no teachers assigned
        return res.json({
          success: true,
          data: [],
          videos: [],
          message: 'Subjects are available but no teachers are assigned to them yet.'
        });
      }
      
      console.log(`📋 Showing videos from ${validTeacherIds.length} teachers for ${boardSubjects.length} board subjects`);
    }
    
    // Safe query logging (handle ObjectId serialization)
    try {
      const queryForLog = JSON.stringify(query, (key, value) => {
        if (value && typeof value === 'object' && value.toString) {
          return value.toString();
        }
        return value;
      }, 2);
      console.log('Video query:', queryForLog);
    } catch (logError) {
      console.log('Video query (could not stringify):', query);
    }
    
    // Get Super Admin exclusive content for this student's own programs
    let exclusiveVideos = [];
    const { scope: studentScope, boards: studentBoards } = await studentExclusiveContentBoards(student, student.assignedClass);
    if (studentBoards.length) {
      try {
        // Build query for exclusive content
        let exclusiveQuery = {
          board: { $in: studentBoards },
          isActive: true,
          isExclusive: true,
          contentChannel: { $ne: 'ott' }, // OTT plays only in the OTT section (signed links, view limits; S-3)
        };
        
        // Add subject filter to exclusive content query if provided
        if (subject) {
          // Subject is stored as ObjectId reference in Content model
          if (mongoose.Types.ObjectId.isValid(subject)) {
            exclusiveQuery.subject = subject;
          }
        }
        
        let exclusiveContent = await Content.find(exclusiveQuery)
        .populate('subject', '_id name productCode classNumber')
        .lean();

        exclusiveContent = await filterContentForStudentAssignments(exclusiveContent, student, student.assignedClass, studentScope);

        console.log(`Found ${exclusiveContent.length} exclusive videos for boards ${studentBoards.join(',')}${subject ? ` with subject ${subject}` : ''}`);

        // Convert Content to video format
        exclusiveVideos = exclusiveContent.map(content => {
          const subjectId = content.subject 
            ? (content.subject._id?.toString() || content.subject.toString()) 
            : (content.subject?.toString() || '');
          
          console.log('📹 Exclusive video:', {
            title: content.title,
            subjectId,
            subjectObject: content.subject
          });
          
          return {
            _id: content._id.toString(),
            title: content.title,
            description: content.description || '',
            videoUrl: content.fileUrl,
            thumbnailUrl: content.thumbnailUrl || '',
            duration: (content.duration || 0) * 60, // Convert minutes to seconds
            subjectId: subjectId,
            subjectName: content.subject?.name || '',
            isYouTubeVideo: content.fileUrl?.includes('youtube.com') || content.fileUrl?.includes('youtu.be'),
            youtubeUrl: (content.fileUrl?.includes('youtube.com') || content.fileUrl?.includes('youtu.be')) ? content.fileUrl : undefined,
            isPublished: true,
            isActive: true,
            difficulty: 'Medium', // Default for exclusive content
            language: 'English',
            source: 'vishwam-edu-exclusive',
            createdAt: content.createdAt,
            topic: content.topic || ''
          };
        });
      } catch (exclusiveError) {
        console.error('Error fetching exclusive content:', exclusiveError);
        // Continue without exclusive videos if there's an error
      }
    }

    // Try to find videos - handle populate errors gracefully
    let videos = [];
    try {
      console.log('🔍 Querying teacher videos with query:', JSON.stringify(query, (key, value) => {
        if (value && typeof value === 'object' && value.toString) {
          return value.toString();
        }
        return value;
      }, 2));
      
      videos = await Video.find(query)
        .populate('createdBy', 'fullName email')
        .sort({ createdAt: -1 });
        
      console.log('✅ Found teacher videos:', videos.length);
      
      // Log video details for debugging
      if (videos.length > 0) {
        videos.forEach(video => {
          console.log('📹 Teacher video:', {
            title: video.title,
            subjectId: video.subjectId,
            subjectIdType: typeof video.subjectId,
            createdBy: video.createdBy?.toString() || video.createdBy,
            isPublished: video.isPublished,
            isActive: video.isActive
          });
        });
      } else {
        console.log('⚠️ No teacher videos found. Checking if videos exist without filters...');
        // Check if videos exist for these teachers at all
        const allTeacherVideos = await Video.find({ createdBy: { $in: teacherIds } }).limit(5);
        console.log(`Found ${allTeacherVideos.length} total videos for teachers:`, teacherIds);
        allTeacherVideos.forEach(v => {
          console.log('  -', v.title, 'subjectId:', v.subjectId, 'isPublished:', v.isPublished);
        });
      }
    } catch (populateError) {
      console.error('Error populating video createdBy:', populateError);
      console.error('Populate error stack:', populateError.stack);
      // Try without populate if populate fails
      try {
        videos = await Video.find(query).sort({ createdAt: -1 });
        console.log('✅ Found teacher videos (without populate):', videos.length);
      } catch (findError) {
        console.error('Error finding videos:', findError);
        console.error('Find error stack:', findError.stack);
        throw findError; // Re-throw to be caught by outer catch
      }
    }
    
    console.log('📊 Summary - Found teacher videos:', videos.length);
    console.log('📊 Summary - Found exclusive videos:', exclusiveVideos.length);

    // Format teacher videos to match expected structure
    const formattedTeacherVideos = videos.map(video => {
      // Handle subjectId - it's stored as a String in Video model
      const subjectIdStr = video.subjectId ? video.subjectId.toString() : '';
      
      console.log('📹 Formatting teacher video:', {
        title: video.title,
        rawSubjectId: video.subjectId,
        subjectIdStr,
        subjectIdType: typeof video.subjectId
      });
      
      return {
        _id: video._id.toString(),
        title: video.title || 'Untitled Video',
        description: video.description || '',
        videoUrl: video.videoUrl || '',
        thumbnailUrl: video.thumbnailUrl || '',
        duration: video.duration || 0,
        subjectId: subjectIdStr,
        subjectName: '', // Will be populated if subjectId is a reference, but Video model uses String
        isYouTubeVideo: video.isYouTubeVideo || false,
        youtubeUrl: video.youtubeUrl || '',
        isPublished: video.isPublished !== false,
        isActive: video.isActive !== false,
        difficulty: video.difficulty || 'Medium',
        language: video.language || 'English',
        source: 'teacher',
        createdAt: video.createdAt
      };
    });

    // Combine teacher videos and exclusive videos
    let allVideos = [...formattedTeacherVideos, ...exclusiveVideos];

    // Filter by subject if provided
    if (subject) {
      const subjectIdStr = subject.toString();
      console.log('🔍 Filtering videos by subject:', {
        requestedSubject: subject,
        requestedSubjectStr: subjectIdStr,
        totalVideosBeforeFilter: allVideos.length,
        teacherVideos: formattedTeacherVideos.length,
        exclusiveVideos: exclusiveVideos.length
      });
      
      // Log all video subjectIds before filtering for debugging
      console.log('📋 All videos before subject filter:');
      allVideos.forEach((v, idx) => {
        console.log(`  ${idx + 1}. "${v.title}" - subjectId: "${v.subjectId}" (type: ${typeof v.subjectId})`);
      });
      
      allVideos = allVideos.filter(v => {
        const vidSubjectId = v.subjectId?.toString() || v.subjectId || '';
        const vidSubjectIdStr = vidSubjectId.toString();
        
        // Try multiple comparison strategies
        const matches = vidSubjectId === subject || 
                       vidSubjectIdStr === subject || 
                       vidSubjectId === subjectIdStr ||
                       vidSubjectIdStr === subjectIdStr ||
                       vidSubjectId === subjectIdStr.toLowerCase() ||
                       vidSubjectIdStr === subjectIdStr.toLowerCase();
        
        if (matches) {
          console.log('✅ Video matches subject filter:', {
            videoTitle: v.title,
            videoSubjectId: vidSubjectId,
            requestedSubject: subject,
            requestedSubjectStr: subjectIdStr,
            source: v.source || 'unknown'
          });
        } else {
          console.log('❌ Video does NOT match subject filter:', {
            videoTitle: v.title,
            videoSubjectId: vidSubjectId,
            requestedSubject: subject,
            requestedSubjectStr: subjectIdStr,
            comparison: {
              exact: vidSubjectId === subject,
              stringMatch: vidSubjectIdStr === subject,
              strExact: vidSubjectId === subjectIdStr,
              strStringMatch: vidSubjectIdStr === subjectIdStr
            }
          });
        }
        
        return matches;
      });
      
      console.log(`📊 Filtered videos: ${allVideos.length} videos match subject ${subject}`);
      if (allVideos.length === 0 && formattedTeacherVideos.length > 0) {
        console.log('⚠️ WARNING: Subject filter removed all teacher videos!');
        console.log('This might indicate a subjectId mismatch. Check the video subjectId format vs requested subject format.');
      }
    }

    // Sort by creation date (newest first)
    allVideos.sort((a, b) => {
      const dateA = new Date(a.createdAt || 0).getTime();
      const dateB = new Date(b.createdAt || 0).getTime();
      return dateB - dateA;
    });

    console.log(`Returning ${allVideos.length} total videos (${formattedTeacherVideos.length} from teacher, ${exclusiveVideos.length} exclusive)`);
    
    res.json({
      success: true,
      data: allVideos,
      videos: allVideos
    });
  } catch (error) {
    console.error('Error fetching student videos:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch videos',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get student's assessments - filtered by assigned subjects and teachers teaching those subjects
router.get('/assessments', async (req, res) => {
  try {
    const { subject } = req.query;
    
    // Check if userId is set
    if (!req.userId) {
      console.error('req.userId is not set in assessments endpoint');
      return res.status(401).json({ 
        success: false, 
        message: 'User not authenticated',
        data: [],
        assessments: [],
        quizzes: []
      });
    }
    
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board')
      .populate('assignedClass', 'classNumber section assignedSubjects');

    console.log('Student assessments request - Student:', {
      id: student?._id,
      board: student?.board || (student?.assignedAdmin?.board),
      classNumber: student?.assignedClass?.classNumber || student?.classNumber,
      email: student?.email,
      role: student?.role,
    });

    if (!student) {
      console.log('Student not found');
      return res.json({
        success: true,
        data: [],
        assessments: [],
        quizzes: [],
      });
    }

    const studentBoard = resolveStudentContentBoard(
      student,
      student.board || student.assignedAdmin?.board
    );

    if (!studentBoard) {
      return res.json({
        success: true,
        data: [],
        assessments: [],
        quizzes: [],
        message: 'No board assigned. Please contact your admin.',
      });
    }

    const { subjects: boardSubjects } = await resolveStudentClassSubjects(student);

    if (boardSubjects.length === 0) {
      console.log('No subjects found for student class');
      return res.json({
        success: true,
        data: [],
        assessments: [],
        quizzes: [],
        message: 'No subjects available for your class yet. Ask your administrator to assign subjects.',
      });
    }

    const boardSubjectIds = boardSubjects.map((s) => s._id?.toString() || s._id.toString());
    
    // Find teachers assigned to the same admin who teach any of these board subjects
    const teachers = await Teacher.find({
      adminId: student.assignedAdmin,
      subjects: { $in: boardSubjects.map(s => s._id) },
      isActive: true
    }).select('_id subjects').lean();
    
    const teacherIds = teachers.map(t => t._id);
    
    // Build a map of which teacher teaches which subject
    const teacherSubjectMap = new Map();
    teachers.forEach(teacher => {
      if (teacher.subjects && Array.isArray(teacher.subjects)) {
        teacher.subjects.forEach(subjId => {
          const subjIdStr = subjId.toString();
          if (boardSubjectIds.includes(subjIdStr)) {
            if (!teacherSubjectMap.has(subjIdStr)) {
              teacherSubjectMap.set(subjIdStr, []);
            }
            teacherSubjectMap.get(subjIdStr).push(teacher._id.toString());
          }
        });
      }
    });
    
    console.log(`Found ${teachers.length} teachers teaching ${boardSubjects.length} board subjects`);
    
    // Build query - show assessments from teachers teaching board subjects
    let query = { 
      isPublished: true,
      createdBy: { $in: teacherIds }
    };
    
    // Add subject filter if provided
    if (subject) {
      // Validate subject belongs to student's board
      const subjectObj = boardSubjects.find(s => 
        (s._id?.toString() === subject.toString()) || 
        (s._id.toString() === subject.toString())
      );
      
      if (!subjectObj) {
        return res.json({
          success: true,
          data: [],
          assessments: [],
          quizzes: [],
          message: 'This subject is not available for your board.'
        });
      }
      
      // Get teachers specifically assigned to this subject
      const subjectTeachers = teacherSubjectMap.get(subject.toString()) || [];
      if (subjectTeachers.length === 0) {
        console.log(`No teachers assigned to subject ${subject}`);
        return res.json({
          success: true,
          data: [],
          assessments: [],
          quizzes: [],
          message: 'No teacher assigned to this subject yet.'
        });
      }
      
      try {
        const subjectDoc = await Subject.findById(subject);
        const subjectName = subjectDoc ? subjectDoc.name : null;
        const subjectIdStr = subject.toString();
        
        console.log('Subject lookup:', { subject, subjectName, subjectIdStr });
        
        // Try ObjectId conversion if valid
        let subjectObjectId = null;
        if (mongoose.Types.ObjectId.isValid(subject)) {
          try {
            subjectObjectId = new mongoose.Types.ObjectId(subject);
          } catch (e) {
            // ignore
          }
        }
        
        // Build subject matching conditions
        const subjectConditions = [];
        
        // Try multiple matching strategies
        subjectConditions.push({ subjectIds: { $in: [subject] } });
        subjectConditions.push({ subjectIds: { $in: [subjectIdStr] } });
        
        if (subjectObjectId) {
          subjectConditions.push({ subjectIds: { $in: [subjectObjectId] } });
        }
        
        if (subjectName) {
          subjectConditions.push({ subjectIds: { $in: [subjectName] } });
        }
        
        // Apply subject filter to query - only from teachers assigned to this subject
        query = {
          $and: [
            { isPublished: true },
            { createdBy: { $in: subjectTeachers } },
            { $or: subjectConditions }
          ]
        };
      } catch (err) {
        console.error('Error in subject filter:', err);
        // Fallback - filter by board subjects
        const subjectConditions = boardSubjectIds.map(subjId => ({
          subjectIds: { $in: [subjId, subjId.toString()] }
        }));
        
        query = {
          $and: [
            { isPublished: true },
            { createdBy: { $in: teacherIds } },
            { $or: subjectConditions }
          ]
        };
      }
    } else {
      // No subject filter - show assessments from board subjects only
      // Only show content for subjects that have assigned teachers
      const subjectConditions = [];
      const validTeacherIds = [];
      
      boardSubjects.forEach(subj => {
        const subjIdStr = subj._id?.toString() || subj._id.toString();
        const teachersForSubject = teacherSubjectMap.get(subjIdStr);
        
        if (teachersForSubject && teachersForSubject.length > 0) {
          // This subject has assigned teachers, include it
          subjectConditions.push({
            subjectIds: { $in: [subjIdStr, subj._id.toString()] }
          });
          validTeacherIds.push(...teachersForSubject);
        }
      });
      
      if (subjectConditions.length > 0 && validTeacherIds.length > 0) {
        query = {
          $and: [
            { isPublished: true },
            { createdBy: { $in: [...new Set(validTeacherIds)] } },
            { $or: subjectConditions }
          ]
        };
      } else {
        // No content available - subjects exist but no teachers assigned
        return res.json({
          success: true,
          data: [],
          assessments: [],
          quizzes: [],
          message: 'Subjects are available but no teachers are assigned to them yet.'
        });
      }
    }
    
    // Try to find assessments - handle populate errors gracefully
    let assessments = [];
    try {
      assessments = await Assessment.find(query)
        .populate('createdBy', 'fullName email')
        .sort({ createdAt: -1 });
    } catch (populateError) {
      console.error('Error populating assessment createdBy:', populateError);
      // Try without populate if populate fails
      assessments = await Assessment.find(query).sort({ createdAt: -1 });
    }
    
    console.log('Found assessments after filter:', assessments.length);
    
    // If subject filter applied but no results, try without subject filter (for debugging)
    if (subject && assessments.length === 0) {
      // Check if there are any assessments at all for these teachers
      const allAssessments = await Assessment.find({
        isPublished: true,
        createdBy: { $in: teacherIds }
      }).limit(1);
      
      if (allAssessments.length > 0) {
        console.log('WARNING: Subject filter returned 0 results but assessments exist');
        console.log('Returning all assessments without subject filter for debugging');
        
        assessments = await Assessment.find({
          isPublished: true,
          createdBy: { $in: teacherIds }
        })
        .populate('createdBy', 'fullName email')
        .sort({ createdAt: -1 });
        console.log('All assessments (no subject filter):', assessments.length);
      }
    }
    
    if (assessments.length > 0) {
      console.log('Sample assessment:', {
        title: assessments[0].title,
        subjectIds: assessments[0].subjectIds,
        subjectIdsType: Array.isArray(assessments[0].subjectIds) ? 'array' : typeof assessments[0].subjectIds,
        subjectIdsValues: Array.isArray(assessments[0].subjectIds) ? assessments[0].subjectIds.map((id) => id?.toString()) : assessments[0].subjectIds?.toString()
      });
    }
    
    res.json({
      success: true,
      data: assessments,
      assessments: assessments,
      quizzes: assessments
    });
  } catch (error) {
    console.error('Error fetching student assessments:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch assessments',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

async function hydrateExamQuestions(examDoc, { hideAnswers = false } = {}) {
  const examId = examDoc?._id;
  if (!examId) return examDoc;

  // Source of truth is Question.exam; fallback to Exam.questions to preserve legacy behavior
  let linkedQuestions = await Question.find({ exam: examId, isActive: { $ne: false } })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  if (!linkedQuestions.length && Array.isArray(examDoc.questions) && examDoc.questions.length > 0) {
    linkedQuestions = await Question.find({
      _id: { $in: examDoc.questions.map((q) => q?._id || q).filter(Boolean) },
      isActive: { $ne: false }
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  // Legacy fallback: some exams may have embedded question objects stored
  // directly in Exam.questions instead of Question documents.
  if (!linkedQuestions.length && Array.isArray(examDoc.questions) && examDoc.questions.length > 0) {
    const embeddedQuestions = examDoc.questions
      .filter((q) => q && typeof q === 'object')
      .filter((q) => q.questionText || q.questionImage || q.questionType || q.options)
      .map((q, index) => ({
        _id: q._id || `embedded-${examId}-${index}`,
        questionText: q.questionText || '',
        questionImage: q.questionImage || undefined,
        questionType: q.questionType || 'mcq',
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: q.correctAnswer,
        marks: Number(q.marks) || 1,
        negativeMarks: Number(q.negativeMarks) || 0,
        explanation: q.explanation || undefined,
        subject: String(q.subject || 'maths').toLowerCase(),
        exam: examId,
      }));
    if (embeddedQuestions.length > 0) {
      linkedQuestions = embeddedQuestions;
    }
  }

  let normalizedQuestions = Array.isArray(linkedQuestions) ? linkedQuestions : [];
  const normalizedTotalMarks = normalizedQuestions.reduce((sum, q) => sum + (Number(q?.marks) || 0), 0);

  // When a student is about to take the exam, never ship the answer key to the
  // browser. The server re-grades submissions in POST /exam-results, so the
  // correct answers / explanations / per-option isCorrect flags are stripped
  // here. They are returned again after submission via the graded result.
  if (hideAnswers) {
    normalizedQuestions = normalizedQuestions.map((q) => {
      const { correctAnswer, explanation, ...rest } = q || {};
      const safeOptions = Array.isArray(rest.options)
        ? rest.options.map((opt) => {
            if (opt && typeof opt === 'object') {
              const { isCorrect, ...optRest } = opt;
              return optRest;
            }
            return opt;
          })
        : rest.options;
      return { ...rest, options: safeOptions };
    });
  }

  return {
    ...examDoc,
    questions: normalizedQuestions,
    totalQuestions:
      normalizedQuestions.length > 0
        ? normalizedQuestions.length
        : Number(examDoc.totalQuestions) || 0,
    totalMarks:
      normalizedQuestions.length > 0
        ? normalizedTotalMarks
        : Number(examDoc.totalMarks) || 0
  };
}

/**
 * Resolve the full question bank for an exam (Question collection + legacy refs + embedded).
 * Must match GET /exam-results/:examId/review so AI analysis and review stay aligned.
 */
async function loadExamQuestionBankForResults(examId) {
  const id = examId ? String(examId) : '';
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return [];
  }
  const examDoc = await Exam.findById(id).lean();
  let questions = await Question.find({ exam: id, isActive: { $ne: false } })
    .sort({ createdAt: 1, _id: 1 })
    .lean();

  if (!questions.length) {
    questions = await Question.find({ exam: id })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  if (!questions.length && Array.isArray(examDoc?.questions) && examDoc.questions.length > 0) {
    questions = await Question.find({
      _id: { $in: examDoc.questions.map((q) => q?._id || q).filter(Boolean) },
      isActive: { $ne: false },
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  if (!questions.length && Array.isArray(examDoc?.questions) && examDoc.questions.length > 0) {
    questions = await Question.find({
      _id: { $in: examDoc.questions.map((q) => q?._id || q).filter(Boolean) },
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  if (!questions.length && Array.isArray(examDoc?.questions) && examDoc.questions.length > 0) {
    questions = examDoc.questions
      .filter((q) => q && typeof q === 'object')
      .filter((q) => q.questionText || q.questionImage || q.questionType || q.options)
      .map((q, index) => ({
        _id: q._id || `embedded-${id}-${index}`,
        questionText: q.questionText || '',
        questionImage: q.questionImage || undefined,
        questionType: q.questionType || 'mcq',
        options: Array.isArray(q.options) ? q.options : [],
        correctAnswer: q.correctAnswer,
        marks: Number(q.marks) || 1,
        negativeMarks: Number(q.negativeMarks) || 0,
        explanation: q.explanation || undefined,
        subject: String(q.subject || 'maths').toLowerCase(),
        exam: id,
      }));
  }

  return questions;
}

/** Ensure exam result JSON includes plain-object answers (Mongoose Map / lean quirks). */
function toPlainExamResultForApi(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  const a = out.answers;
  if (a instanceof Map) {
    out.answers = Object.fromEntries(a);
  } else if (a && typeof a === 'object' && typeof a.get === 'function' && typeof a.set === 'function') {
    try {
      out.answers = Object.fromEntries(a);
    } catch (_e) {
      out.answers = { ...a };
    }
  }
  return out;
}

async function loadOpenProductCodes() {
  const rows = await Product.find({ isActive: { $ne: false }, openAccess: true }).select('code').lean();
  return rows.map((row) => normalizeProductCode(row.code)).filter(Boolean);
}

function examVisibleForStudentProduct(exam, assignments, openCodes) {
  const code = normalizeProductCode(exam?.productCode);
  if (!code) return true;
  if (openCodes.some((open) => productCodesMatchCatalog(open, code))) return true;
  return studentHasProductAccess(assignments, code);
}

async function loadStudentSchoolPlace(studentAdminId) {
  if (!studentAdminId || !mongoose.Types.ObjectId.isValid(String(studentAdminId))) {
    return { state: '', zone: '' };
  }
  const [admin, school] = await Promise.all([
    User.findById(studentAdminId).select('schoolDetails').lean(),
    School.findOne({ adminUserId: studentAdminId }).select('schoolDetails').lean(),
  ]);
  const schoolDetails = school?.schoolDetails || {};
  const adminDetails = admin?.schoolDetails || {};
  return {
    state: schoolDetails.state || adminDetails.state || '',
    zone: schoolDetails.area || adminDetails.area || '',
    district: schoolDetails.district || adminDetails.district || '',
  };
}

const canStudentAccessExam = (exam, studentAdminId, place = {}) => {
  if (!exam) return false;
  return studentMatchesExamAudience(exam, {
    adminId: studentAdminId,
    state: place.state,
    zone: place.zone,
    district: place.district,
  });
};

// Get student's exams (respect school targeting)
router.get('/exams', async (req, res) => {
  try {
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board')
      .populate('assignedClass', 'classNumber section');

    if (!student) {
      return res.json({
        success: true,
        data: []
      });
    }

    const studentClassNumber = resolveStudentClassNumber(student, student.assignedClass);
    const studentAdminId = student.assignedAdmin?._id || student.assignedAdmin;
    const [studentProducts, openProductCodes, schoolPlace] = await Promise.all([
      getStudentProductAssignments(student, student.assignedClass),
      loadOpenProductCodes(),
      loadStudentSchoolPlace(studentAdminId),
    ]);

    // Keep exam discovery broad at DB level, then enforce school targeting in-memory.
    const query = {
      createdByRole: 'super-admin',
      isActive: true
    };

    console.log('📋 Student exams base query:', JSON.stringify(query, null, 2));

    // Get all exams created by Super Admin - no board restrictions
    const exams = await Exam.find(query)
      .populate('createdBy', 'fullName email')
      .populate('targetSchools', 'schoolName fullName email')
      .sort({ createdAt: -1 })
      .lean();

    const hydratedExams = await Promise.all(
      exams.map((exam) => hydrateExamQuestions(exam, { hideAnswers: true }))
    );

    // Only show exams that:
    // 1) student is allowed to access by school targeting
    // 2) have uploaded questions (avoid empty exam cards)
    const publishedExams = hydratedExams.filter((exam) => {
      if (!canStudentAccessExam(exam, studentAdminId, schoolPlace)) return false;
      if (!examVisibleForStudentProduct(exam, studentProducts, openProductCodes)) return false;
      if (!examMatchesStudentAssignedClass(exam, studentClassNumber)) return false;
      return Array.isArray(exam?.questions) && exam.questions.length > 0;
    });

    console.log(
      `✅ Found ${publishedExams.length} accessible exams for class ${studentClassNumber || 'unset'} (from ${hydratedExams.length} total)`
    );
    
    res.json({
      success: true,
      data: publishedExams
    });
  } catch (error) {
    console.error('Error fetching student exams:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch exams' });
  }
});

// Get student's teachers (filtered by assigned admin)
router.get('/teachers', getStudentAdminId, async (req, res) => {
  try {
    const teachers = await Teacher.find({ 
      adminId: req.studentAdminId,
      isActive: true 
    }).populate('createdBy', 'fullName email');
    
    res.json({
      success: true,
      data: teachers
    });
  } catch (error) {
    console.error('Error fetching student teachers:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch teachers' });
  }
});

// Get specific exam with questions (respect school targeting)
router.get('/exams/:examId', async (req, res) => {
  try {
    const { examId } = req.params;
    
    const student = await User.findById(req.userId).populate('assignedClass', 'classNumber section');
    if (!student) {
      return res.status(404).json({ 
        success: false, 
        message: 'Student not found' 
      });
    }
    
    const exam = await Exam.findOne({ 
      _id: examId,
      createdByRole: 'super-admin',
      isActive: true 
    }).lean();
    
    if (!exam) {
      return res.status(404).json({ 
        success: false, 
        message: 'Exam not found or access denied' 
      });
    }

    const studentClassNumber = resolveStudentClassNumber(student, student.assignedClass);
    const studentAdminId = student.assignedAdmin?._id || student.assignedAdmin;
    const [studentProducts, openProductCodes, schoolPlace] = await Promise.all([
      getStudentProductAssignments(student, student.assignedClass),
      loadOpenProductCodes(),
      loadStudentSchoolPlace(studentAdminId),
    ]);
    if (!canStudentAccessExam(exam, studentAdminId, schoolPlace)) {
      return res.status(403).json({
        success: false,
        message: 'This exam is not assigned to your school.'
      });
    }
    if (!examVisibleForStudentProduct(exam, studentProducts, openProductCodes)) {
      return res.status(403).json({
        success: false,
        message: 'This exam is not available for your product.',
      });
    }
    if (!examMatchesStudentAssignedClass(exam, studentClassNumber)) {
      return res.status(403).json({
        success: false,
        message: 'This exam is not assigned to your class.'
      });
    }

    const hydratedExam = await hydrateExamQuestions(exam, { hideAnswers: true });

    if (!Array.isArray(hydratedExam?.questions) || hydratedExam.questions.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Exam is not available yet. Questions have not been uploaded.'
      });
    }

    res.json({
      success: true,
      data: hydratedExam
    });
  } catch (error) {
    console.error('Error fetching exam:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch exam' });
  }
});

// Get Vishwam Edu Content (filtered by board and class assigned subjects)
router.get(['/vishwam-edu-content', '/asli-prep-content'], async (req, res) => {
  try {
    const { subject, type, topic, class: classParam, channel } = req.query;
    
    console.log('📚 Fetching Vishwam Edu content for student:', req.userId);
    console.log('Query params:', { subject, type, topic });

    const { getStudentSchoolProgramContext, applySchoolProgramContentFilters, isAllowedContentType } =
      await import('../utils/schoolProgram.js');
    const programCtx = await getStudentSchoolProgramContext(req.userId);

    // OTT has its own school access rules (filterOttContentsForStudent below); the school-program
    // content rules would hide every OTT video, as they already do not apply on the teacher route.
    const isOtt = channel === 'ott';
    if (!isOtt && type && type !== 'all' && !isAllowedContentType(type, programCtx.isVishwamEduExclusive)) {
      return res.json({ success: true, data: [] });
    }
    
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board curriculumBoard isAsliPrepExclusive schoolId productCodes primaryProductCode')
      .populate('assignedClass', 'classNumber section assignedSubjects productCode');
    
    if (!student) {
      console.log('❌ Student not found');
      return res.json({
        success: true,
        data: []
      });
    }
    
    console.log('📚 Resolving subjects: class assignedSubjects ∪ board+class matches (incl. Vishwam Edu)');

    const studentClassDoc = await resolveStudentClassDoc(student);
    const adminBoard =
      student.assignedAdmin?.board ||
      (await User.findById(student.assignedAdmin).select('board').lean())?.board ||
      student.board;

    let librarySubjectIds = await resolveStudentSubjectIdsForLibrary(
      student,
      adminBoard,
      studentClassDoc
    );

    const { filterToActiveCatalogSubjectIds, buildActiveSubjectIdSet, filterContentRowsForActiveCatalog } =
      await import('../utils/activeCatalog.js');
    librarySubjectIds = await filterToActiveCatalogSubjectIds(librarySubjectIds);

    if (librarySubjectIds.length === 0) {
      console.log('❌ No subjects resolved for student class');
      return res.json({
        success: true,
        data: [],
        message:
          'No subjects available for your class yet. Ask your administrator to assign subjects or confirm your class.',
      });
    }

    const boardUpper = resolveStudentContentBoard(student, adminBoard);
    const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
      board: boardUpper,
    });
    const activeIdSet = buildActiveSubjectIdSet(contentSubjectIds);

    console.log(
      `📚 Library subjects: ${librarySubjectIds.length}, content query ids (incl. siblings): ${contentSubjectIds.length}, board: ${boardUpper}`
    );

    const {
      normalizeClassNumberLabel,
      resolveStudentClassNumber,
      filterContentsForStudentClass,
    } = await import('../utils/studentClassContent.js');
    const { getProductAssignmentsForAdmin, resolveProductCodeForClassNumber } =
      await import('../services/productLicenseService.js');
    const { normalizeProductCode } = await import('../constants/products.js');
    const assignments = await getStudentProductAssignments(student, studentClassDoc);
    const studentClassNumberEarly = resolveStudentClassNumber(student, studentClassDoc);
    const licensedProductCode =
      normalizeProductCode(studentClassDoc?.productCode) ||
      normalizeProductCode(student.assignedClass?.productCode) ||
      resolveProductCodeForClassNumber(studentClassNumberEarly, assignments);

    // Build query — include content on MATHS_6 when student has clean MATHS assigned.
    const query = {
      subject: { $in: contentSubjectIds },
      isActive: true,
    };

    if (channel === 'ott') {
      query.contentChannel = 'ott';
    } else if (channel === 'learning_path') {
      query.contentChannel = 'learning_path';
    } else if (!channel) {
      query.$or = [
        { contentChannel: { $exists: false } },
        { contentChannel: null },
        { contentChannel: 'curriculum' },
        { contentChannel: 'learning_path' },
      ];
    }

    if (subject && subject !== 'all' && mongoose.Types.ObjectId.isValid(subject)) {
      const allowed = await subjectIdAllowedWithSiblings(subject, librarySubjectIds, {
        board: boardUpper,
      });
      if (allowed) {
        const resolved = await resolveSubjectContentIds(subject, { board: boardUpper });
        query.subject = { $in: resolved };
      } else {
        console.log('⚠️ Requested subject not in class assigned subjects');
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

    const useCatalogOrder =
      channel === 'ott' || channel === 'learning_path';
    let contents = await Content.find(query)
      .populate('subject', 'name isActive board classNumber productCode')
      .sort(useCatalogOrder ? { catalogOrder: 1, createdAt: 1 } : { createdAt: -1 })
      .lean();

    contents = filterContentRowsForActiveCatalog(contents, activeIdSet);

    if (!isOtt) contents = applySchoolProgramContentFilters(contents, programCtx);
    contents = await filterContentForStudentAssignments(contents, student, studentClassDoc);

    const studentClassNumber = resolveStudentClassNumber(student, studentClassDoc);

    if (channel === 'ott' || channel === 'learning_path') {
      const {
        buildStudentOttContext,
        filterOttContentsForStudent,
        filterLearningContentsStrict,
        getOttRestrictionsForStudent,
      } = await import('../utils/studentOttAccess.js');

      if (channel === 'ott') {
        const restrictions = await getOttRestrictionsForStudent(student);
        if (restrictions.status === 'suspended') {
          return res.json({
            success: true,
            data: [],
            message: 'Viswam OTT is suspended for your school. Contact your administrator.',
          });
        }
        const ottCtx = await buildStudentOttContext(
          student,
          studentClassDoc,
          librarySubjectIds,
          contentSubjectIds,
        );
        contents = filterOttContentsForStudent(contents, ottCtx, restrictions);
      }
    }

    if (classParam && classParam !== 'all' && String(classParam).trim() !== '') {
      const want = normalizeClassNumberLabel(classParam);
      if (want && want !== studentClassNumber) {
        contents = [];
      }
    }

    const subjectPlain = subject;
    if (
      subjectPlain &&
      subjectPlain !== 'all' &&
      String(subjectPlain).trim() !== '' &&
      !mongoose.Types.ObjectId.isValid(subjectPlain)
    ) {
      const want = String(subjectPlain).trim().toLowerCase();
      contents = contents.filter(
        (c) => plainSubjectName(c.subject?.name || '').toLowerCase() === want
      );
    }

    console.log(`✅ Found ${contents.length} contents for student's class subjects (after class/subject filters)`);

    const { enrichContentDurations } = await import('../utils/enrichContentDurations.js');
    contents = await enrichContentDurations(contents);

    const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
    contents = contents.map(mapContentMediaUrls);

    if (channel === 'ott') {
      const { stripOttStreamUrlsForClient } = await import('../services/ottDownloadService.js');
      const client =
        String(req.query.client || req.headers['x-viswam-client'] || 'web').toLowerCase();
      contents = stripOttStreamUrlsForClient(contents, client);
      const { getOttRestrictionsForStudent } = await import('../utils/studentOttAccess.js');
      const { getOttDeliverySettings } = await import('../services/ottStreamService.js');
      const { attachStreamViewStatsToCatalog } = await import('../services/ottUsageService.js');
      const restrictions = await getOttRestrictionsForStudent(student);
      const delivery = getOttDeliverySettings(restrictions);
      contents = await attachStreamViewStatsToCatalog(
        req.userId,
        contents,
        delivery.maxVideoViews,
      );
    }

    if (channel === 'ott') {
      const { compareVideosByChapter } = await import('../utils/catalogOrder.js');
      contents.sort(compareVideosByChapter);
    } else if (useCatalogOrder) {
      const { compareContentCatalogOrder } = await import('../utils/catalogOrder.js');
      contents.sort(compareContentCatalogOrder);
    }

    res.json({
      success: true,
      data: contents
    });
  } catch (error) {
    console.error('❌ Error fetching Vishwam Edu content:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch content', error: error.message });
  }
});

// Platform library content for subjects the student struggled with (exam report)
router.get('/weak-subject-content', async (req, res) => {
  try {
    const subjectsRaw = req.query.subjects;
    const weakQueryNames =
      typeof subjectsRaw === 'string'
        ? subjectsRaw
            .split(',')
            .map((s) => String(s).trim().toLowerCase())
            .filter(Boolean)
        : [];

    const topicsRaw = req.query.topics;
    const weakQueryTopics =
      typeof topicsRaw === 'string'
        ? topicsRaw
            .split(',')
            .map((s) => String(s).trim().toLowerCase())
            .filter(Boolean)
        : [];

    const topicRowsRaw = req.query.topicRows;
    let weakTopicRows = parseWeakTopicRowsFromQuery(
      typeof topicRowsRaw === 'string' ? topicRowsRaw : '',
    );
    if (weakTopicRows.length === 0 && weakQueryTopics.length > 0) {
      weakTopicRows = weakQueryTopics.map((topic) => ({ subject: '', topic }));
    }

    const emptyPayload = () => ({
      success: true,
      data: {
        Video: [],
        TextBook: [],
        Workbook: [],
        Material: [],
      },
      weakSubjects: weakQueryNames.map((n) =>
        n ? `${n.charAt(0).toUpperCase()}${n.slice(1)}` : ''
      ),
    });

    if (weakQueryNames.length === 0) {
      return res.json({
        ...emptyPayload(),
        weakSubjects: [],
      });
    }

    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board')
      .populate('assignedClass', 'classNumber section assignedSubjects');

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const studentClassDoc = await resolveStudentClassDoc(student);
    const adminBoard =
      student.assignedAdmin?.board ||
      (await User.findById(student.assignedAdmin).select('board').lean())?.board ||
      student.board;

    const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(
      student,
      adminBoard,
      studentClassDoc
    );

    if (!librarySubjectIds.length) {
      return res.json(emptyPayload());
    }

    const boardUpper = resolveStudentContentBoard(student, adminBoard);
    const contentSubjectIds = await resolveSubjectContentIdsMany(librarySubjectIds, {
      board: boardUpper,
    });

    const CONTENT_TYPES = ['Video', 'TextBook', 'Workbook', 'Material'];

    let contents = await Content.find({
      subject: { $in: contentSubjectIds },
      isActive: true,
      type: { $in: CONTENT_TYPES },
    })
      .populate('subject', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const matchesWeakSubject = (doc) => {
      const plain = plainSubjectName(doc.subject?.name || '').toLowerCase().trim();
      if (!plain) return false;
      return weakQueryNames.some((w) => {
        if (!w) return false;
        return plain.includes(w) || w.includes(plain);
      });
    };

    const matchesWeakTopicForDoc = (doc) => {
      const plain = plainSubjectName(doc.subject?.name || '').toLowerCase().trim();
      const searchable = [doc.topic, doc.title, doc.description].filter(Boolean).join(' ');
      return weakTopicRows.some((row) => {
        if (row.subject && !subjectSlugMatches(plain, row.subject)) return false;
        return topicFuzzyMatch(searchable, row.topic);
      });
    };

    const strictTopicFilter = weakTopicRows.length > 0;
    let filtered = contents.filter((doc) => {
      if (!matchesWeakSubject(doc)) return false;
      if (!strictTopicFilter) {
        doc._topicMatch = false;
        return true;
      }
      const topicOk = matchesWeakTopicForDoc(doc);
      doc._topicMatch = topicOk;
      return topicOk;
    });

    const { resolveStudentClassNumber, filterContentsForStudentClass } = await import(
      '../utils/studentClassContent.js'
    );
    const weakStudentClassNumber = resolveStudentClassNumber(student, studentClassDoc);
    filtered = await filterContentForStudentAssignments(filtered, student, studentClassDoc);

    filtered.sort((a, b) => {
      const aMatch = a._topicMatch ? 1 : 0;
      const bMatch = b._topicMatch ? 1 : 0;
      return bMatch - aMatch;
    });

    const mapRow = (c) => ({
      _id: String(c._id),
      title: c.title || '',
      description: c.description || '',
      fileUrl:
        c.fileUrl || (Array.isArray(c.fileUrls) && c.fileUrls.length ? c.fileUrls[0] : '') || '',
      thumbnailUrl: c.thumbnailUrl || '',
      topic: c.topic || '',
      subject: {
        _id: String(c.subject?._id || ''),
        name: c.subject?.name || '',
      },
    });

    const data = {
      Video: [],
      TextBook: [],
      Workbook: [],
      Material: [],
    };

    for (const t of CONTENT_TYPES) {
      const forType = filtered.filter((c) => c.type === t).slice(0, 3);
      data[t] = forType.map(mapRow);
    }

    res.json({
      success: true,
      data,
      weakSubjects: weakQueryNames.map((n) =>
        n ? `${n.charAt(0).toUpperCase()}${n.slice(1)}` : ''
      ),
    });
  } catch (error) {
    console.error('❌ Error fetching weak-subject content:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch weak-subject content',
      error: error.message,
    });
  }
});

// Get IQ/Rank Boost questions for student (filtered by class)
router.get('/iq-rank-questions', async (req, res) => {
  try {
    const { classNumber, subject, difficulty } = req.query;
    
    const student = await User.findById(req.userId)
      .populate('assignedClass', 'classNumber');
    if (!student) {
      return res.json({ success: true, data: [] });
    }

    // Get student's class number - check assignedClass first, then classNumber field
    let studentClassNumber = classNumber;
    if (!studentClassNumber) {
      if (student.assignedClass && student.assignedClass.classNumber) {
        studentClassNumber = student.assignedClass.classNumber;
      } else if (student.classNumber) {
        studentClassNumber = student.classNumber;
      }
    }
    
    if (!studentClassNumber || studentClassNumber === 'Unassigned') {
      return res.json({
        success: true,
        data: [],
        message: 'No class assigned. Please contact your administrator.'
      });
    }

    const IQRankQuestion = (await import('../models/IQRankQuestion.js')).default;

    // Build query - filter by student's class
    const query = {
      classNumber: studentClassNumber.toString(),
      isActive: true
    };

    // Optional filters
    if (subject && subject !== 'all') {
      query.subject = subject;
    }
    if (difficulty && difficulty !== 'all') {
      query.difficulty = difficulty;
    }

    const questions = await IQRankQuestion.find(query)
      .populate('subject', 'name')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: questions,
      questions: questions,
      classNumber: studentClassNumber.toString()
    });
  } catch (error) {
    console.error('Error fetching IQ/Rank questions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch questions'
    });
  }
});

// Save IQ/Rank Boost quiz result
router.post('/iq-rank-quiz-result', async (req, res) => {
  try {
    const { subjectId, totalQuestions, correctAnswers, incorrectAnswers, unattempted, score, answers } = req.body;
    
    if (!subjectId || totalQuestions === undefined || score === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields'
      });
    }

    const student = await User.findById(req.userId)
      .populate('assignedClass', 'classNumber');
    
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    // Get student's class number
    let studentClassNumber = null;
    if (student.assignedClass && student.assignedClass.classNumber) {
      studentClassNumber = student.assignedClass.classNumber;
    } else if (student.classNumber) {
      studentClassNumber = student.classNumber;
    }

    if (!studentClassNumber || studentClassNumber === 'Unassigned') {
      return res.status(400).json({
        success: false,
        message: 'No class assigned. Please contact your administrator.'
      });
    }

    const IQRankQuizResult = (await import('../models/IQRankQuizResult.js')).default;

    // Check if result already exists for this user and subject
    const existingResult = await IQRankQuizResult.findOne({
      userId: req.userId,
      subject: subjectId
    });

    const resultData = {
      userId: req.userId,
      subject: subjectId,
      classNumber: studentClassNumber.toString(),
      totalQuestions,
      correctAnswers: correctAnswers || 0,
      incorrectAnswers: incorrectAnswers || 0,
      unattempted: unattempted || 0,
      score,
      answers: answers || {},
      completedAt: new Date()
    };

    let quizResult;
    if (existingResult) {
      // Update existing result
      quizResult = await IQRankQuizResult.findByIdAndUpdate(
        existingResult._id,
        resultData,
        { new: true }
      ).populate('subject', 'name');
    } else {
      // Create new result
      quizResult = new IQRankQuizResult(resultData);
      await quizResult.save();
      await quizResult.populate('subject', 'name');
    }

    res.json({
      success: true,
      message: 'Quiz result saved successfully',
      data: quizResult
    });
  } catch (error) {
    console.error('Error saving quiz result:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save quiz result'
    });
  }
});

// Get IQ/Rank Boost quiz results for student (grouped by subject)
router.get('/iq-rank-quiz-results', async (req, res) => {
  try {
    const IQRankQuizResult = (await import('../models/IQRankQuizResult.js')).default;

    const results = await IQRankQuizResult.find({
      userId: req.userId
    })
      .populate('subject', 'name')
      .sort({ completedAt: -1 });

    // Group results by subject (get latest result per subject)
    const subjectResults = new Map();
    results.forEach((result) => {
      const subjectId = result.subject._id.toString();
      if (!subjectResults.has(subjectId)) {
        subjectResults.set(subjectId, {
          subjectId: subjectId,
          subjectName: result.subject.name,
          score: result.score,
          totalQuestions: result.totalQuestions,
          correctAnswers: result.correctAnswers,
          completedAt: result.completedAt
        });
      }
    });

    res.json({
      success: true,
      data: Array.from(subjectResults.values())
    });
  } catch (error) {
    console.error('Error fetching quiz results:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch quiz results'
    });
  }
});

// Submit homework
router.post('/homework-submission', async (req, res) => {
  try {
    const { homeworkId, submissionLink, description } = req.body;
    
    if (!homeworkId || !submissionLink) {
      return res.status(400).json({
        success: false,
        message: 'Homework ID and submission link are required'
      });
    }

    // Validate URL format
    try {
      new URL(submissionLink);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: 'Invalid URL format for submission link'
      });
    }

    // Get homework content to verify it exists and get subject
    const Content = (await import('../models/Content.js')).default;
    const homework = await Content.findById(homeworkId)
      .populate('subject', 'name');
    
    if (!homework) {
      return res.status(404).json({
        success: false,
        message: 'Homework not found'
      });
    }

    if (homework.type !== 'Homework') {
      return res.status(400).json({
        success: false,
        message: 'Content is not a homework assignment'
      });
    }

    const HomeworkSubmission = (await import('../models/HomeworkSubmission.js')).default;

    // Check if submission already exists
    const existingSubmission = await HomeworkSubmission.findOne({
      homeworkId: homeworkId,
      studentId: req.userId
    });

    const submissionData = {
      homeworkId: homeworkId,
      studentId: req.userId,
      subjectId: homework.subject._id || homework.subject,
      submissionLink: submissionLink.trim(),
      description: description ? description.trim() : '',
      isMarkedAsDone: true,
      submittedAt: new Date()
    };

    let submission;
    if (existingSubmission) {
      // Update existing submission
      submission = await HomeworkSubmission.findByIdAndUpdate(
        existingSubmission._id,
        submissionData,
        { new: true }
      )
        .populate('homeworkId', 'title fileUrl deadline')
        .populate('subjectId', 'name');
    } else {
      // Create new submission
      submission = new HomeworkSubmission(submissionData);
      await submission.save();
      await submission.populate('homeworkId', 'title fileUrl deadline');
      await submission.populate('subjectId', 'name');
    }

    res.json({
      success: true,
      message: 'Homework submitted successfully',
      data: submission
    });
  } catch (error) {
    console.error('Error submitting homework:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit homework'
    });
  }
});

// Get homework submission for a specific homework
router.get('/homework-submission/:homeworkId', async (req, res) => {
  try {
    const { homeworkId } = req.params;

    const HomeworkSubmission = (await import('../models/HomeworkSubmission.js')).default;

    const submission = await HomeworkSubmission.findOne({
      homeworkId: homeworkId,
      studentId: req.userId
    })
      .populate('homeworkId', 'title fileUrl deadline')
      .populate('subjectId', 'name');

    if (!submission) {
      return res.json({
        success: true,
        data: null,
        message: 'No submission found'
      });
    }

    res.json({
      success: true,
      data: submission
    });
  } catch (error) {
    console.error('Error fetching homework submission:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch homework submission'
    });
  }
});

// Get all homework submissions for student
router.get('/homework-submissions', async (req, res) => {
  try {
    const HomeworkSubmission = (await import('../models/HomeworkSubmission.js')).default;

    const submissions = await HomeworkSubmission.find({
      studentId: req.userId
    })
      .populate('homeworkId', 'title fileUrl deadline type')
      .populate('subjectId', 'name')
      .sort({ submittedAt: -1 });

    res.json({
      success: true,
      data: submissions
    });
  } catch (error) {
    console.error('Error fetching homework submissions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch homework submissions'
    });
  }
});

function remainingExamSeconds(exam, startedAt) {
  const durationSec = Math.max(60, (Number(exam?.duration) || 60) * 60);
  const elapsed = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  return Math.max(0, durationSec - Math.max(0, elapsed));
}

router.get('/exam-drafts/:examId', async (req, res) => {
  try {
    const { examId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(examId)) {
      return res.status(400).json({ success: false, message: 'Invalid exam ID format' });
    }
    const ExamDraft = (await import('../models/ExamDraft.js')).default;
    const draft = await ExamDraft.findOne({ examId, userId: req.userId, status: 'in_progress' }).lean();
    if (!draft) return res.json({ success: true, data: null });
    const exam = await Exam.findById(examId).select('duration').lean();
    return res.json({
      success: true,
      data: {
        answers: draft.answers || {},
        questionTimings: draft.questionTimings || {},
        startedAt: draft.startedAt,
        remainingSeconds: remainingExamSeconds(exam, draft.startedAt),
      },
    });
  } catch (error) {
    console.error('Exam draft read failed:', error);
    return res.status(500).json({ success: false, message: 'Could not load saved answers' });
  }
});

router.put('/exam-drafts/:examId', async (req, res) => {
  try {
    const { examId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(examId)) {
      return res.status(400).json({ success: false, message: 'Invalid exam ID format' });
    }
    const exam = await Exam.findById(examId).select('duration startDate endDate isActive').lean();
    if (!exam || exam.isActive === false) {
      return res.status(404).json({ success: false, message: 'Exam not found' });
    }
    const now = Date.now();
    const start = new Date(exam.startDate).getTime();
    const end = new Date(exam.endDate).getTime();
    if (Number.isFinite(start) && now < start) {
      return res.status(403).json({ success: false, message: 'This exam has not started yet.' });
    }
    if (Number.isFinite(end) && now > end) {
      return res.status(403).json({ success: false, message: 'This exam is closed.' });
    }

    const ExamDraft = (await import('../models/ExamDraft.js')).default;
    let draft = await ExamDraft.findOne({ examId, userId: req.userId, status: 'in_progress' });
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const questionTimings = req.body?.questionTimings && typeof req.body.questionTimings === 'object'
      ? req.body.questionTimings
      : {};
    if (!draft) {
      draft = await ExamDraft.create({
        examId,
        userId: req.userId,
        answers,
        questionTimings,
        startedAt: new Date(),
      });
    } else {
      draft.answers = answers;
      draft.questionTimings = questionTimings;
      await draft.save();
    }
    return res.json({
      success: true,
      data: {
        startedAt: draft.startedAt,
        remainingSeconds: remainingExamSeconds(exam, draft.startedAt),
      },
    });
  } catch (error) {
    console.error('Exam draft save failed:', error);
    return res.status(500).json({ success: false, message: 'Could not save answers' });
  }
});

// Get student's exam results
router.get('/exam-results', async (req, res) => {
  try {
    console.log('📋 Fetching exam results for student:', req.userId);
    console.log('📋 Request user:', req.user);
    
    if (!req.userId) {
      console.error('❌ req.userId is not set');
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }

    // Convert userId to ObjectId to ensure proper matching
    const mongoose = (await import('mongoose')).default;
    const userId = mongoose.Types.ObjectId.isValid(req.userId) 
      ? new mongoose.Types.ObjectId(req.userId) 
      : req.userId;

    const ExamResult = (await import('../models/ExamResult.js')).default;

    // Do NOT populate examId: if the Exam doc was removed, populate() sets examId to null
    // and the client loses the id (breaks Attempted Exams / rankings). examTitle is on the row.
    const results = await ExamResult.find({ userId: userId }).sort({ completedAt: -1 });

    const normalizedResults = results.map((row) => {
      const correct = Number(row?.correctAnswers || 0);
      const wrong = Number(row?.wrongAnswers || 0);
      const unattempted = Number(row?.unattempted || 0);
      const total = Number(row?.totalQuestions || 0) || (correct + wrong + unattempted);
      const derivedPercentage = total > 0
        ? Math.round((correct / total) * 10000) / 100
        : 0;

      const plain = typeof row?.toObject === 'function'
        ? row.toObject({ flattenMaps: true })
        : row;

      const rawExamId = plain.examId;
      const examIdStr =
        rawExamId != null
          ? typeof rawExamId === 'object' && rawExamId._id != null
            ? String(rawExamId._id)
            : String(rawExamId)
          : null;

      return {
        ...plain,
        examId: examIdStr,
        attemptNumber: Number(plain.attemptNumber) >= 1 ? Number(plain.attemptNumber) : 1,
        percentage: derivedPercentage,
      };
    });

    const normalizedResultsDeduped = dedupeExamResultRows(normalizedResults);
    if (normalizedResultsDeduped.length !== normalizedResults.length) {
      console.log(
        `📋 Deduped exam results: ${normalizedResults.length} → ${normalizedResultsDeduped.length} rows for student ${req.userId}`
      );
    }

    console.log(`✅ Found ${results.length} exam results for student ${req.userId}`);
    console.log(`📋 Returning ${normalizedResultsDeduped.length} result rows (after dedupe)`);
    console.log(`📋 Query filter used: { userId: ${userId} }`);

    // Normalize userId on each row for logging only. Do NOT drop rows here: `find({ userId })`
    // already scopes data; comparing with String(userId) vs populated refs produced false
    // mismatches (e.g. "[object Object]") and returned an empty list to the client.
    const expectedUserIdStr = String(userId);
    const toResultUserIdStr = (r) => {
      const v = r?.userId;
      if (v == null || v === '') return '';
      if (typeof v === 'string' || typeof v === 'number') return String(v);
      if (typeof v === 'object') {
        if (v._id != null) return String(v._id);
        if (v.$oid != null) return String(v.$oid);
        if (typeof v.toHexString === 'function') return v.toHexString();
      }
      try {
        const s = v?.toString?.() ?? String(v);
        return s === '[object Object]' ? '' : s;
      } catch {
        return '';
      }
    };
    const mismatched = normalizedResultsDeduped.filter(
      (r) => toResultUserIdStr(r) !== expectedUserIdStr
    );
    if (mismatched.length > 0) {
      console.error(
        `⚠️ WARNING: ${mismatched.length} exam result row(s) have unexpected userId shape vs query; still returning all rows from find({ userId }). Sample:`,
        mismatched.slice(0, 2).map((r) => ({ stored: toResultUserIdStr(r), expected: expectedUserIdStr }))
      );
    }

    // Log first result structure for debugging
    if (normalizedResultsDeduped.length > 0) {
      console.log('📋 Sample result structure:', {
        examId: normalizedResultsDeduped[0].examId,
        userId: normalizedResultsDeduped[0].userId?.toString?.() || String(normalizedResultsDeduped[0].userId),
        examTitle: normalizedResultsDeduped[0].examTitle,
        percentage: normalizedResultsDeduped[0].percentage,
      });
    }
    
    res.json({
      success: true,
      data: normalizedResultsDeduped
    });
  } catch (error) {
    console.error('❌ Error fetching exam results:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch exam results',
      error: error.message 
    });
  }
});

// AI exam analysis removed
router.post('/exam-results/ai-analysis', async (req, res) => {
  return res.status(410).json({
    success: false,
    message: 'AI exam analysis is no longer available.',
  });
});
// Get full review payload for an attempted exam (includes correct answers).
router.get('/exam-results/:examId/review', async (req, res) => {
  try {
    const { examId } = req.params;
    const resultId = req.query?.resultId ? String(req.query.resultId).trim() : '';
    if (!req.userId) {
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }
    if (!examId) {
      return res.status(400).json({ success: false, message: 'examId is required' });
    }

    const mongooseLib = (await import('mongoose')).default;
    const ExamResult = (await import('../models/ExamResult.js')).default;
    let latestResult = null;

    if (resultId && mongooseLib.Types.ObjectId.isValid(resultId)) {
      latestResult = await ExamResult.findOne({
        _id: resultId,
        userId: req.userId,
        examId,
      }).lean();
    }
    if (!latestResult) {
      latestResult = await ExamResult.findOne({
        userId: req.userId,
        examId,
      })
        .sort({ completedAt: -1, updatedAt: -1, createdAt: -1 })
        .lean();
    }

    if (!latestResult) {
      return res.status(404).json({ success: false, message: 'No attempted result found for this exam' });
    }

    const examDoc = await Exam.findById(examId).lean();
    const questions = await loadExamQuestionBankForResults(examId);

    return res.json({
      success: true,
      data: {
        result: toPlainExamResultForApi(latestResult),
        exam: examDoc
          ? {
              _id: examDoc._id,
              title: examDoc.title,
              totalQuestions: examDoc.totalQuestions,
              totalMarks: examDoc.totalMarks,
            }
          : null,
        questions,
      },
    });
  } catch (error) {
    console.error('❌ Error fetching exam review payload:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch exam review payload',
      error: error.message,
    });
  }
});

// Extract the comparable text of a stored correctAnswer value, handling the
// legacy shapes we've seen in the DB: plain string, number, option-object
// `{ text }`, or `{ label }`.
function extractAnswerText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    return String(value.text ?? value.label ?? value._id ?? '');
  }
  return String(value);
}

function buildOptionMeta(question) {
  const options = Array.isArray(question?.options) ? question.options : [];
  return options.map((opt, index) => {
    const text = extractAnswerText(opt).trim();
    const textNorm = text.toLowerCase();
    const id = String(opt?._id || '').trim();
    return {
      index,
      letter: String.fromCharCode(65 + index),
      text,
      textNorm,
      id,
    };
  });
}

function resolveAnswerToken(question, value) {
  const raw = extractAnswerText(value).trim();
  if (!raw) return '';
  const rawNorm = raw.toLowerCase();

  if (question?.questionType === 'integer') {
    return rawNorm;
  }

  const optionMeta = buildOptionMeta(question);
  if (!optionMeta.length) return rawNorm;

  // Numeric answer token: support both 0-based and 1-based legacy formats.
  if (/^-?\d+$/.test(rawNorm)) {
    const n = parseInt(rawNorm, 10);
    if (n >= 0 && n < optionMeta.length) return optionMeta[n].textNorm;
    if (n >= 1 && n <= optionMeta.length) return optionMeta[n - 1].textNorm;
  }

  // Letter token: A/B/C/D.
  if (/^[a-z]$/i.test(rawNorm)) {
    const byLetter = optionMeta.find((o) => o.letter.toLowerCase() === rawNorm);
    if (byLetter) return byLetter.textNorm;
  }

  // Option-A / option1 style token.
  const optionMatch = rawNorm.match(/^option\s*([a-z0-9])$/);
  if (optionMatch) {
    const token = optionMatch[1];
    if (/^\d$/.test(token)) {
      const n = parseInt(token, 10);
      if (n >= 1 && n <= optionMeta.length) return optionMeta[n - 1].textNorm;
      if (n >= 0 && n < optionMeta.length) return optionMeta[n].textNorm;
    }
    if (/^[a-z]$/.test(token)) {
      const byLetter = optionMeta.find((o) => o.letter.toLowerCase() === token);
      if (byLetter) return byLetter.textNorm;
    }
  }

  // Match by option id.
  const byId = optionMeta.find((o) => o.id && o.id === raw);
  if (byId) return byId.textNorm;

  // Match by normalized option text.
  const byText = optionMeta.find((o) => o.textNorm && o.textNorm === rawNorm);
  if (byText) return byText.textNorm;

  return rawNorm;
}

function resolveAnswerList(question, value) {
  const list = Array.isArray(value) ? value : [value];
  return list
    .map((item) => resolveAnswerToken(question, item))
    .filter(Boolean);
}

function normalizeAnswersMap(answers) {
  if (!answers) return {};
  if (answers instanceof Map) {
    return Object.fromEntries(Array.from(answers.entries()).map(([k, v]) => [String(k), v]));
  }
  if (typeof answers === 'object' && !Array.isArray(answers)) {
    return Object.fromEntries(Object.entries(answers).map(([k, v]) => [String(k), v]));
  }
  return {};
}

/** Resolve stored answer for a question (handles _id / index / legacy key shapes). */
function lookupUserAnswerFromMap(answerMap, question, index) {
  const map = answerMap && typeof answerMap === 'object' ? answerMap : {};
  const id = String(question?._id ?? '').trim();
  const candidates = [
    id,
    id ? id.toLowerCase() : '',
    `q-${index}`,
    String(index),
    String(index + 1),
    question?.id != null ? String(question.id) : '',
  ].filter(Boolean);
  for (const key of candidates) {
    if (map[key] !== undefined && map[key] !== null && map[key] !== '') {
      return map[key];
    }
  }
  return undefined;
}

function buildAnalyticsByQuestionId(savedExamResult) {
  const byId = new Map();
  if (!savedExamResult || !Array.isArray(savedExamResult.questionAnalytics)) {
    return byId;
  }
  savedExamResult.questionAnalytics.forEach((row, idx) => {
    const qid = String(row?.questionId || `q-${idx}`).trim();
    if (qid) byId.set(qid, row);
    byId.set(`q-${idx}`, row);
    if (Number.isFinite(Number(row?.index))) {
      byId.set(`q-${Number(row.index)}`, row);
    }
  });
  return byId;
}

function subjectEntriesFromWiseScore(subjectWiseScore) {
  return Object.entries(subjectWiseScore || {})
    .map(([subject, score]) => {
      const total = Number(score?.total || 0);
      const correct = Number(score?.correct || 0);
      const marks = Number(score?.marks || 0);
      const percentage = total > 0 ? Math.round((correct / total) * 10000) / 100 : 0;
      return { subject: String(subject).toLowerCase(), total, correct, marks, percentage };
    })
    .filter((x) => x.total > 0);
}

/** Server-side grading for analysis — matches POST /exam-results logic. */
function gradeExamAttemptFromBank(questions, answerMap, examDoc = null) {
  const subjectWiseScore = {};
  let correctAnswers = 0;
  let wrongAnswers = 0;
  let obtainedMarks = 0;
  let totalMarks = 0;
  let pendingManual = 0;

  (questions || []).forEach((q, index) => {
    const userAnswer = lookupUserAnswerFromMap(answerMap, q, index);
    const marks = Number(q.marks) || 0;
    const negativeMarks = Number(q.negativeMarks) || 0;
    totalMarks += marks;
    const subjectKey = resolveExamQuestionSubjectKey(q, examDoc);
    if (!subjectWiseScore[subjectKey]) {
      subjectWiseScore[subjectKey] = { correct: 0, total: 0, marks: 0 };
    }
    subjectWiseScore[subjectKey].total += 1;

    const hasAnswer = !(userAnswer === undefined || userAnswer === null || userAnswer === '' || (Array.isArray(userAnswer) && userAnswer.length === 0));
    if (q.questionType === 'descriptive') {
      if (hasAnswer) pendingManual += 1;
      return;
    }

    if (isAnswerCorrect(q, userAnswer)) {
      correctAnswers += 1;
      obtainedMarks += marks;
      subjectWiseScore[subjectKey].correct += 1;
      subjectWiseScore[subjectKey].marks += marks;
    } else if (hasAnswer) {
      wrongAnswers += 1;
      obtainedMarks -= negativeMarks;
    }
  });

  const totalQuestions = (questions || []).length;
  const unattempted = Math.max(0, totalQuestions - correctAnswers - wrongAnswers - pendingManual);
  const percentage =
    totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 10000) / 100 : 0;

  return {
    correctAnswers,
    wrongAnswers,
    unattempted,
    obtainedMarks,
    totalMarks,
    totalQuestions,
    percentage,
    subjectWiseScore,
  };
}

// Single source of truth for "is this user answer correct for this question".
// Mirrors the client's previous checkAnswer so existing exams grade identically.
function isAnswerCorrect(question, userAnswer) {
  if (userAnswer === undefined || userAnswer === null || userAnswer === '') {
    return false;
  }

  if (question.questionType === 'integer') {
    const userResolved = resolveAnswerToken(question, userAnswer);
    const correctResolved = resolveAnswerToken(question, question.correctAnswer);
    const userNum = Number(userResolved);
    const correctNum = Number(correctResolved);
    if (Number.isFinite(userNum) && Number.isFinite(correctNum)) {
      return userNum === correctNum;
    }
    return userResolved === correctResolved;
  }

  if (question.questionType === 'mcq') {
    const correctText = resolveAnswerToken(question, question.correctAnswer);
    const userText = resolveAnswerToken(question, userAnswer);
    return !!correctText && userText === correctText;
  }

  if (question.questionType === 'fill_blank') {
    const norm = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const userText = norm(resolveAnswerToken(question, userAnswer));
    if (!userText) return false;
    const expected = Array.isArray(question.correctAnswer) ? question.correctAnswer : [question.correctAnswer];
    return expected.some((item) => norm(resolveAnswerToken(question, item)) === userText);
  }

  if (question.questionType === 'descriptive') {
    return false;
  }

  if (question.questionType === 'multiple') {
    const correctList = resolveAnswerList(question, question.correctAnswer);
    const userList = resolveAnswerList(question, userAnswer);
    if (correctList.length !== userList.length) return false;
    const userSet = new Set(userList);
    return correctList.every((a) => userSet.has(a));
  }

  return false;
}

// Save exam results (server-authoritative grading).
router.post('/exam-results', async (req, res) => {
  try {
    const { examId, examTitle, timeTaken, answers, questionTimings } = req.body || {};

    console.log('📋 Saving exam result for student:', req.userId);
    console.log('📋 Exam ID:', examId);

    if (!req.userId) {
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }
    if (!examId) {
      return res.status(400).json({ success: false, message: 'examId is required' });
    }

    // Get student's assigned admin and curriculum board for analytics bucketing.
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board curriculumBoard isAsliPrepExclusive')
      .populate('assignedClass', 'classNumber section');
    if (!student) {
      return res.status(400).json({ success: false, message: 'Student not found' });
    }

    const displayBoard = resolveUserDisplayBoard(student, student.assignedAdmin);
    const resolvedBoard = displayBoard
      ? String(displayBoard).trim().toUpperCase()
      : String(student.board || student.assignedAdmin?.board || 'ASLI_EXCLUSIVE_SCHOOLS')
          .trim()
          .toUpperCase();

    // Load the real questions from the DB and grade against THEM — never trust
    // client-supplied correctAnswers / obtainedMarks / percentage. The student
    // could have crafted the request in DevTools.
    const examDoc = await Exam.findById(examId).lean();
    if (examDoc) {
      const [studentProducts, openProductCodes] = await Promise.all([
        getStudentProductAssignments(student, student.assignedClass),
        loadOpenProductCodes(),
      ]);
      if (!examVisibleForStudentProduct(examDoc, studentProducts, openProductCodes)) {
        return res.status(403).json({
          success: false,
          message: 'This exam is not available for your product.',
        });
      }
      const studentAdminId = student.assignedAdmin?._id || student.assignedAdmin;
      const schoolPlace = await loadStudentSchoolPlace(studentAdminId);
      if (!canStudentAccessExam(examDoc, studentAdminId, schoolPlace)) {
        return res.status(403).json({
          success: false,
          message: 'This exam is not assigned to your school.',
        });
      }
    }
    const questions = await Question.find({ exam: examId, isActive: { $ne: false } })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    let effectiveQuestions = Array.isArray(questions) ? questions : [];

    if (!effectiveQuestions.length && Array.isArray(examDoc?.questions) && examDoc.questions.length > 0) {
      effectiveQuestions = await Question.find({
        _id: { $in: examDoc.questions.map((q) => q?._id || q).filter(Boolean) },
        isActive: { $ne: false }
      })
        .sort({ createdAt: 1, _id: 1 })
        .lean();
    }

    if (!effectiveQuestions.length && Array.isArray(examDoc?.questions) && examDoc.questions.length > 0) {
      effectiveQuestions = examDoc.questions
        .filter((q) => q && typeof q === 'object')
        .filter((q) => q.questionText || q.questionImage || q.questionType || q.options)
        .map((q, index) => ({
          _id: q._id || `embedded-${examId}-${index}`,
          questionText: q.questionText || '',
          questionImage: q.questionImage || undefined,
          questionType: q.questionType || 'mcq',
          options: Array.isArray(q.options) ? q.options : [],
          correctAnswer: q.correctAnswer,
          marks: Number(q.marks) || 1,
          negativeMarks: Number(q.negativeMarks) || 0,
          explanation: q.explanation || undefined,
          subject: resolveExamQuestionSubjectKey(q, examDoc),
          chapter: String(q.chapter || q.topic || q.chapterName || '').trim(),
          exam: examId,
        }));
    }

    const answerMap = (answers && typeof answers === 'object') ? answers : {};

    let correctAnswers = 0;
    let wrongAnswers = 0;
    let obtainedMarks = 0;
    let totalMarks = 0;
    let pendingManual = 0;
    const subjectWiseScore = {};

    effectiveQuestions.forEach((q) => {
      const qId = String(q._id);
      const userAnswer = answerMap[qId];
      const marks = Number(q.marks) || 0;
      const negativeMarks = Number(q.negativeMarks) || 0;
      totalMarks += marks;
      const subjectKey = resolveExamQuestionSubjectKey(q, examDoc);
      const subjectBucket =
        subjectWiseScore[subjectKey] ||
        (subjectWiseScore[subjectKey] = { correct: 0, total: 0, marks: 0 });
      subjectBucket.total += 1;

      const hasAnswer = !(userAnswer === undefined || userAnswer === null || userAnswer === '' || (Array.isArray(userAnswer) && userAnswer.length === 0));
      if (q.questionType === 'descriptive') {
        if (hasAnswer) pendingManual += 1;
        return;
      }

      if (isAnswerCorrect(q, userAnswer)) {
        correctAnswers += 1;
        obtainedMarks += marks;
        subjectBucket.correct += 1;
        subjectBucket.marks += marks;
      } else if (hasAnswer) {
        wrongAnswers += 1;
        obtainedMarks -= negativeMarks;
      }
    });

    const totalQuestions = effectiveQuestions.length;
    const unattempted = Math.max(0, totalQuestions - correctAnswers - wrongAnswers - pendingManual);
    // Student-facing percentage should be based on all questions:
    // correct answers out of total questions (including unattempted).
    const percentage = totalQuestions > 0
      ? Math.round((correctAnswers / totalQuestions) * 10000) / 100
      : 0;
    const perQuestionAnalytics = buildPerQuestionAttemptAnalytics({
      questions: effectiveQuestions,
      answers: answerMap,
      questionTimings,
      isAnswerCorrect,
    });

    const ExamResult = (await import('../models/ExamResult.js')).default;
    const maxAttempts = Math.max(1, Number(examDoc?.maxAttempts) || 1);
    const priorCount = await ExamResult.countDocuments({
      userId: req.userId,
      examId,
    });
    if (priorCount >= maxAttempts) {
      return res.status(403).json({
        success: false,
        message: `Maximum attempts (${maxAttempts}) reached for this exam.`,
      });
    }
    const attemptNumber = priorCount + 1;

    const resultData = {
      examId,
      userId: req.userId,
      adminId: student.assignedAdmin || null,
      board: normalizeSchoolBoard(resolvedBoard),
      examTitle: examTitle || examDoc?.title || '',
      totalQuestions,
      correctAnswers,
      wrongAnswers,
      unattempted,
      totalMarks,
      obtainedMarks,
      percentage,
      timeTaken: Number(timeTaken) || 0,
      subjectWiseScore,
      answers: answerMap,
      questionAnalytics: perQuestionAnalytics,
      completedAt: new Date(),
      attemptNumber,
      objectiveMarks: obtainedMarks,
      pendingManual,
      evaluationStatus: pendingManual > 0 ? 'pending_manual' : 'complete',
      manualMarks: {},
    };

    const examResult = await ExamResult.create(resultData);
    try {
      const ExamDraft = (await import('../models/ExamDraft.js')).default;
      await ExamDraft.updateMany(
        { examId, userId: req.userId, status: 'in_progress' },
        { $set: { status: 'submitted' } },
      );
    } catch (draftErr) {
      console.warn('Exam draft close skipped:', draftErr?.message || draftErr);
    }


    console.log('✅ Exam result saved (server-graded)');
    console.log('📋 Scored:', {
      examId: examResult.examId?.toString(),
      userId: examResult.userId?.toString(),
      correct: correctAnswers,
      wrong: wrongAnswers,
      obtainedMarks,
      totalMarks,
      percentage,
    });

    // Return the full result AND the graded questions (with correctAnswer /
    // explanation) so the client can render the post-submission review UI
    // without needing a separate request.
    res.status(201).json({
      success: true,
      message: 'Result saved successfully',
      data: {
        ...examResult.toObject({ flattenMaps: true }),
        questions: effectiveQuestions,
      },
    });
  } catch (error) {
    console.error('❌ Failed to save exam result:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({
      success: false,
      message: 'Failed to save result',
      error: error.message,
    });
  }
});

router.get('/exam/:examId/advanced-analytics', async (req, res) => {
  try {
    const { examId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(examId)) {
      return res.status(400).json({ success: false, message: 'Invalid exam id' });
    }

    const ExamResult = (await import('../models/ExamResult.js')).default;
    const latestResult = await ExamResult.findOne({
      userId: req.userId,
      examId,
    })
      .sort({ completedAt: -1 })
      .lean();

    if (!latestResult) {
      return res.status(404).json({
        success: false,
        message: 'No completed result found for this exam.',
      });
    }

    const examQuestions = await Question.find({
      exam: examId,
      isActive: { $ne: false },
    })
      .sort({ createdAt: 1, _id: 1 })
      .lean();

    const questionAnalytics =
      Array.isArray(latestResult.questionAnalytics) && latestResult.questionAnalytics.length > 0
        ? enrichQuestionAnalyticsFromExamQuestions(
            latestResult.questionAnalytics.map((item, index) => ({
              ...item,
              questionId: String(item.questionId || ''),
              index: Number(item.index ?? index),
              subject: String(item.subject || 'unknown').toLowerCase(),
              chapter: String(item.chapter || 'General'),
            })),
            examQuestions
          )
        : buildPerQuestionAttemptAnalytics({
            questions: examQuestions,
            answers: latestResult.answers || {},
            questionTimings: latestResult.questionTimings || {},
            isAnswerCorrect,
          });

    const advanced = generateAdvancedAnalytics({
      examResult: latestResult,
      questionAnalytics,
    });

    res.json({
      success: true,
      data: advanced,
      sampleMockData: req.query.includeMock === 'true' ? advancedAnalyticsMockData : undefined,
    });
  } catch (error) {
    console.error('Advanced analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate advanced analytics',
      error: error.message,
    });
  }
});

// Student Ranking Routes
router.get('/rankings', getAllStudentRankings);
router.get('/exams/:examId/ranking', getStudentExamRanking);

// Get student's remarks from teachers
router.get('/remarks', async (req, res) => {
  try {
    const studentId = req.userId;
    
    if (!studentId) {
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }

    // Get all remarks for this student
    const remarks = await StudentRemark.find({ studentId })
      .populate('teacherId', 'fullName email')
      .populate('subject', 'name')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: remarks
    });
  } catch (error) {
    console.error('Get student remarks error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch remarks',
      error: error.message 
    });
  }
});

// Get student's subjects via class → subject links (no name-suffix matching)
async function getStudentSubjectsHandler(req, res) {
  try {
    // Get student with assigned admin and assignedClass
    const student = await User.findById(req.userId)
      .populate('assignedAdmin', 'board')
      .populate('assignedClass', 'classNumber section assignedSubjects')
      .select('-password');
    
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    
    if (!student.assignedAdmin) {
      return res.json({
        success: true,
        subjects: [],
        data: [],
        message: 'No admin assigned. Please contact your administrator.'
      });
    }
    
    // Get admin's board to filter subjects
    const admin = await User.findById(student.assignedAdmin);
    if (!admin) {
      console.error('Admin not found for student:', student.email);
      return res.json({
        success: true,
        subjects: [],
        data: [],
        message: 'Admin not found. Please contact your administrator.'
      });
    }
    
    const adminBoard = admin.board || student.board;
    
    if (!adminBoard) {
      console.error('No board assigned to admin:', admin.email);
      return res.json({
        success: true,
        subjects: [],
        data: [],
        message: 'No board assigned to admin. Please contact your administrator.'
      });
    }
    
    const studentClassDoc = await resolveStudentClassDoc(student);
    const subjectIdList = await resolveStudentSubjectIdsForLibrary(
      student,
      adminBoard,
      studentClassDoc
    );

    if (subjectIdList.length === 0) {
      console.log('📚 No subjects resolved for student class/browse.');
      return res.json({
        success: true,
        subjects: [],
        data: [],
        message:
          'No subjects available for your class yet. Ask your administrator to assign subjects or confirm your class.',
      });
    }

    const { filterToActiveCatalogSubjectIds } = await import('../utils/activeCatalog.js');
    const activeSubjectIdList = await filterToActiveCatalogSubjectIds(subjectIdList);

    const subjects = await Subject.find({
      _id: { $in: activeSubjectIdList },
      isActive: true,
      name: { $not: /__deleted__/ },
    })
      .sort({ name: 1 })
      .lean();

    const boardUpper = resolveStudentContentBoard(student, adminBoard);

    console.log(`📚 Returning ${subjects.length} active catalog subjects after class + board merge`);
    
    // Get teachers assigned to this admin who teach these subjects
    const Teacher = (await import('../models/Teacher.js')).default;
    const teachers = await Teacher.find({
      adminId: student.assignedAdmin,
      subjects: { $in: subjects.map(s => s._id) },
      isActive: true
    })
    .select('_id subjects fullName email phone department qualifications')
    .lean();
    
    console.log(`Found ${teachers.length} teachers teaching subjects for admin ${student.assignedAdmin}`);
    
    // Build map of subject to teachers
    const subjectTeachersMap = new Map();
    teachers.forEach(teacher => {
      if (teacher.subjects && Array.isArray(teacher.subjects)) {
        teacher.subjects.forEach((subjId) => {
          const subjIdStr = subjId.toString();
          if (!subjectTeachersMap.has(subjIdStr)) {
            subjectTeachersMap.set(subjIdStr, []);
          }
          subjectTeachersMap.get(subjIdStr).push({
            _id: teacher._id,
            name: teacher.fullName || 'Unknown Teacher',
            email: teacher.email || '',
            phone: teacher.phone || '',
            department: teacher.department || '',
            qualifications: teacher.qualifications || ''
          });
        });
      }
    });
    
    console.log('Subject-Teacher mapping:', Array.from(subjectTeachersMap.entries()).map(([subjId, teachers]) => ({
      subjectId: subjId,
      teachers: teachers.map((t) => t.name)
    })));
    
    // Format subjects with teacher information + content counts (sibling subject ids)
    const formattedSubjects = await Promise.all(
      subjects.map(async (subject) => {
        const subjectIdStr = subject._id.toString();
        const assignedTeachers = subjectTeachersMap.get(subjectIdStr) || [];
        const contentSubjectIds = await resolveSubjectContentIds(subject._id, {
          board: boardUpper,
        });
        const contentCount = await Content.countDocuments({
          subject: { $in: contentSubjectIds },
          isActive: true,
        });

        return {
          _id: subject._id,
          id: subjectIdStr,
          name: subject.name,
          description: subject.description || '',
          board: subject.board,
          code: subject.code || '',
          teachers: assignedTeachers,
          teacherCount: assignedTeachers.length,
          contentCount,
        };
      })
    );
    
    console.log(`✅ Returning ${formattedSubjects.length} subjects with teacher info`);
    console.log('Sample subject with teachers:', formattedSubjects[0] ? {
      name: formattedSubjects[0].name,
      teacherCount: formattedSubjects[0].teacherCount,
      teachers: formattedSubjects[0].teachers
    } : 'none');
    
    res.json({
      success: true,
      subjects: formattedSubjects,
      data: formattedSubjects
    });
  } catch (error) {
    console.error('Error fetching student subjects:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch subjects' });
  }
}

router.get('/subjects', getStudentSubjectsHandler);
router.get('/my-subjects', getStudentSubjectsHandler);

router.get('/learning-paths/content', async (req, res) => {
  try {
    const { loadStudentLearningPathContents } = await import(
      '../utils/studentLearningPathContent.js'
    );
    const data = await loadStudentLearningPathContents(req.userId);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('student learning-paths/content:', error);
    return res.status(500).json({ success: false, message: 'Failed to load learning path content' });
  }
});

// Get assigned quizzes for student
router.get('/quizzes', async (req, res) => {
  try {
    const userId = req.userId;
    
    // Get student with assigned class
    const student = await User.findById(userId)
      .populate('assignedClass', '_id classNumber section')
      .select('-password');
    
    if (!student || student.role !== 'student') {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    
    if (!student.assignedClass) {
      return res.json({
        success: true,
        data: [],
        message: 'No class assigned. Quizzes will appear here once you are assigned to a class.'
      });
    }
    
    // Find quizzes assigned to student's class
    const quizzes = await Assessment.find({
      assignedClasses: student.assignedClass._id,
      isPublished: true
    })
    .populate('subjectIds', 'name')
    .populate('createdBy', 'fullName email')
    .populate('assignedClasses', 'classNumber section')
    .sort({ createdAt: -1 });
    
    // Format quizzes with attempt information
    const formattedQuizzes = await Promise.all(quizzes.map(async (quiz) => {
      const attempt = quiz.attempts?.find((a) => 
        a.user && a.user.toString() === userId
      );
      
      return {
        _id: quiz._id,
        title: quiz.title,
        description: quiz.description,
        subject: quiz.subjectIds?.[0]?.name || 'Unknown',
        difficulty: quiz.difficulty,
        duration: quiz.duration,
        totalPoints: quiz.totalPoints,
        questionCount: quiz.questions?.length || 0,
        createdAt: quiz.createdAt,
        createdBy: quiz.createdBy,
        hasAttempted: !!attempt,
        bestScore: attempt?.score || null,
        completedAt: attempt?.completedAt || null
      };
    }));
    
    res.json({
      success: true,
      data: formattedQuizzes
    });
  } catch (error) {
    console.error('Get student quizzes error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch quizzes', error: error.message });
  }
});

// Get specific quiz by ID for student
router.get('/quizzes/:quizId', async (req, res) => {
  try {
    const { quizId } = req.params;
    const userId = req.userId;
    
    // Get student with assigned class
    const student = await User.findById(userId)
      .populate('assignedClass', '_id classNumber section')
      .select('-password');
    
    if (!student || student.role !== 'student') {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    
    if (!student.assignedClass) {
      return res.status(403).json({ 
        success: false, 
        message: 'No class assigned. Please contact your administrator.' 
      });
    }
    
    // Find quiz assigned to student's class
    const quiz = await Assessment.findOne({
      _id: quizId,
      assignedClasses: student.assignedClass._id,
      isPublished: true
    })
    .populate('subjectIds', 'name')
    .populate('createdBy', 'fullName email')
    .select('-attempts'); // Don't send attempts to prevent cheating
    
    if (!quiz) {
      return res.status(404).json({ 
        success: false, 
        message: 'Quiz not found or you do not have access to it' 
      });
    }
    
    res.json({
      success: true,
      data: quiz
    });
  } catch (error) {
    console.error('Get quiz by ID error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch quiz' });
  }
});

// Submit quiz attempt
router.post('/quizzes/:quizId/submit', async (req, res) => {
  try {
    const { quizId } = req.params;
    const { answers, score, timeTaken } = req.body;
    const userId = req.userId;
    
    const quiz = await Assessment.findById(quizId);
    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Quiz not found' });
    }
    
    // Remove existing attempt if any
    if (quiz.attempts) {
      quiz.attempts = quiz.attempts.filter(
        (attempt) => {
          const attemptUserId = attempt.user ? (attempt.user.toString ? attempt.user.toString() : String(attempt.user)) : null;
          return attemptUserId !== userId;
        }
      );
    } else {
      quiz.attempts = [];
    }
    
    // Add new attempt
    quiz.attempts.push({
      user: userId,
      score: score,
      answers: answers,
      completedAt: new Date()
    });
    
    await quiz.save();

    const { handleQuizSubmitGamification } = await import('../services/gamificationService.js');
    const gamification = await handleQuizSubmitGamification(
      userId,
      Number(score) || 0,
      Number(quiz.totalPoints) || 0
    );

    const { subjectId, chapter } = req.body || {};
    let chapterProgress = null;
    if (
      gamification.passed &&
      subjectId &&
      mongoose.Types.ObjectId.isValid(subjectId) &&
      chapter != null &&
      String(chapter).trim() !== ''
    ) {
      const StudentVideoChapterProgress = (
        await import('../models/StudentVideoChapterProgress.js')
      ).default;
      const chKey = String(chapter).replace(/\D/g, '') || String(chapter);
      const existing = await StudentVideoChapterProgress.findOne({ userId, subjectId }).lean();
      const quizPassed = { ...(existing?.chapterQuizPassed || {}), [chKey]: true };
      const today = new Date().toDateString();
      const completedAt = {
        ...(existing?.chapterCompletedAt || {}),
        [chKey]: existing?.chapterCompletedAt?.[chKey] || today,
      };
      chapterProgress = await StudentVideoChapterProgress.findOneAndUpdate(
        { userId, subjectId },
        {
          $set: { chapterQuizPassed: quizPassed, chapterCompletedAt: completedAt },
          $setOnInsert: { userId, subjectId },
        },
        { upsert: true, new: true, lean: true }
      );
    }
    
    res.json({
      success: true,
      message: 'Quiz submitted successfully',
      data: {
        score,
        totalPoints: quiz.totalPoints,
        passed: gamification.passed,
        xpAwarded: gamification.xpAwarded,
        gamification: gamification.profile,
        chapterProgress: chapterProgress
          ? {
              subjectId: String(chapterProgress.subjectId),
              chapterQuizPassed: chapterProgress.chapterQuizPassed,
              chapterCompletedAt: chapterProgress.chapterCompletedAt,
            }
          : null,
      }
    });
  } catch (error) {
    console.error('Submit quiz error:', error);
    res.status(500).json({ success: false, message: 'Failed to submit quiz' });
  }
});

// Gamification profile (persisted XP, coins, badges)
router.get('/gamification-profile', async (req, res) => {
  try {
    const { getGamificationProfile } = await import('../services/gamificationService.js');
    const profile = await getGamificationProfile(req.userId);
    if (!profile) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    console.error('Gamification profile error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch gamification profile' });
  }
});

// Video chapter unlock dates (Today's Tasks — one chapter per day after all modules complete)
router.get('/video-chapter-progress', async (req, res) => {
  try {
    const userId = req.userId;
    const StudentVideoChapterProgress = (
      await import('../models/StudentVideoChapterProgress.js')
    ).default;
    const rows = await StudentVideoChapterProgress.find({ userId }).lean();
    const bySubject = {};
    const quizPassedBySubject = {};
    for (const row of rows) {
      bySubject[String(row.subjectId)] = row.chapterCompletedAt || {};
      quizPassedBySubject[String(row.subjectId)] = row.chapterQuizPassed || {};
    }
    res.json({ success: true, data: bySubject, quizPassedBySubject });
  } catch (error) {
    console.error('Get video chapter progress error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch video chapter progress' });
  }
});

router.post('/video-chapter-progress', async (req, res) => {
  try {
    const userId = req.userId;
    const { subjectId, chapterCompletedAt, chapterQuizPassed } = req.body;
    if (!subjectId || !mongoose.Types.ObjectId.isValid(subjectId)) {
      return res.status(400).json({ success: false, message: 'Valid subjectId is required' });
    }
    if (!chapterCompletedAt || typeof chapterCompletedAt !== 'object') {
      return res.status(400).json({ success: false, message: 'chapterCompletedAt object is required' });
    }

    const StudentVideoChapterProgress = (
      await import('../models/StudentVideoChapterProgress.js')
    ).default;
    const incoming = {};
    for (const [ch, dateVal] of Object.entries(chapterCompletedAt)) {
      const key = String(ch).replace(/\D/g, '') || String(ch);
      if (!key) continue;
      incoming[key] = String(dateVal || '').trim();
    }

    const existing = await StudentVideoChapterProgress.findOne({ userId, subjectId }).lean();
    const merged = { ...(existing?.chapterCompletedAt || {}), ...incoming };

    let mergedQuiz = existing?.chapterQuizPassed || {};
    if (chapterQuizPassed && typeof chapterQuizPassed === 'object') {
      mergedQuiz = { ...mergedQuiz };
      for (const [ch, val] of Object.entries(chapterQuizPassed)) {
        const key = String(ch).replace(/\D/g, '') || String(ch);
        if (key && val) mergedQuiz[key] = true;
      }
    }

    const row = await StudentVideoChapterProgress.findOneAndUpdate(
      { userId, subjectId },
      {
        $set: { chapterCompletedAt: merged, chapterQuizPassed: mergedQuiz },
        $setOnInsert: { userId, subjectId },
      },
      { upsert: true, new: true, runValidators: true }
    ).lean();

    res.json({
      success: true,
      message: 'Video chapter progress saved',
      data: {
        subjectId: String(row.subjectId),
        chapterCompletedAt: row.chapterCompletedAt,
        chapterQuizPassed: row.chapterQuizPassed || {},
      },
    });
  } catch (error) {
    console.error('Save video chapter progress error:', error);
    res.status(500).json({ success: false, message: 'Failed to save video chapter progress' });
  }
});

// Save or update learning progress for content
router.post('/content-progress', async (req, res) => {
  try {
    const userId = req.userId;
    const { contentId, completed, progress, timeSpent } = req.body;
    
    if (!contentId) {
      return res.status(400).json({ success: false, message: 'Content ID is required' });
    }
    
    const UserProgress = (await import('../models/UserProgress.js')).default;
    const Content = (await import('../models/Content.js')).default;
    
    // Verify content exists
    const content = await Content.findById(contentId)
      .populate('subject', 'name classNumber productCode')
      .lean();
    if (!content) {
      return res.status(404).json({ success: false, message: 'Content not found' });
    }

    if (content.contentChannel === 'ott') {
      const UserModel = (await import('../models/User.js')).default;
      const student = await UserModel.findById(userId)
        .populate('assignedAdmin', 'schoolId productCodes primaryProductCode')
        .populate('assignedClass', 'classNumber productCode assignedSubjects')
        .lean();
      const { resolveStudentClassDoc } = await import('../utils/studentClassSubjects.js');
      const studentClassDoc = await resolveStudentClassDoc(student);
      const { resolveStudentSubjectIdsForLibrary } = await import('../utils/studentLibraryContents.js');
      const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(student, studentClassDoc);
      const { resolveSubjectContentIdsMany } = await import('../utils/resolveSubjectContentIds.js');
      const boardUpper = resolveStudentContentBoard(student, student?.assignedAdmin?.board);
      const contentSubjectIds = librarySubjectIds.length
        ? await resolveSubjectContentIdsMany(librarySubjectIds, { board: boardUpper })
        : [];
      const {
        buildStudentOttContext,
        studentCanAccessOttContent,
        getOttRestrictionsForStudent,
      } = await import('../utils/studentOttAccess.js');
      const ottCtx = await buildStudentOttContext(
        student,
        studentClassDoc,
        librarySubjectIds,
        contentSubjectIds,
      );
      const restrictions = await getOttRestrictionsForStudent(student);
      if (!studentCanAccessOttContent(content, ottCtx, restrictions)) {
        return res.status(403).json({
          success: false,
          message:
            'This video is not available for your class or product license. Only content assigned to your class can be viewed.',
        });
      }
    }
    
    // Find or create progress record
    let userProgress = await UserProgress.findOne({
      userId: userId,
      contentId: contentId
    });
    
    if (userProgress) {
      // Update existing progress
      if (completed !== undefined) userProgress.completed = completed;
      if (progress !== undefined) userProgress.progress = Math.min(100, Math.max(0, progress));
      if (timeSpent !== undefined) userProgress.timeSpent = timeSpent;
      userProgress.lastAccessed = new Date();
      await userProgress.save();
    } else {
      // Create new progress record
      userProgress = new UserProgress({
        userId: userId,
        contentId: contentId,
        completed: completed || false,
        progress: progress ? Math.min(100, Math.max(0, progress)) : 0,
        timeSpent: timeSpent || 0,
        lastAccessed: new Date()
      });
      await userProgress.save();
    }
    
    res.json({
      success: true,
      message: 'Learning progress saved successfully',
      data: userProgress
    });
  } catch (error) {
    console.error('Save content progress error:', error);
    res.status(500).json({ success: false, message: 'Failed to save learning progress' });
  }
});

// Get learning progress for a student (for teacher dashboard)
router.get('/learning-progress', async (req, res) => {
  try {
    const userId = req.userId;
    const { subjectId } = req.query;
    
    const UserProgress = (await import('../models/UserProgress.js')).default;
    const Content = (await import('../models/Content.js')).default;
    
    // Build query
    const query = { userId: userId, contentId: { $exists: true, $ne: null } };
    
    // If subjectId is provided, filter by subject (must be a valid ObjectId)
    if (subjectId) {
      if (!mongoose.Types.ObjectId.isValid(subjectId)) {
        return res.status(400).json({
          success: false,
          message: 'subjectId must be a valid MongoDB id',
        });
      }
      const contentIds = await Content.find({ subject: subjectId }).select('_id');
      query.contentId = { $in: contentIds.map(c => c._id) };
    }
    
    const progressRecords = await UserProgress.find(query)
      .populate('contentId', 'title type subject')
      .sort({ lastAccessed: -1 });
    
    // Calculate overall progress
    const totalContent = subjectId 
      ? await Content.countDocuments({ subject: subjectId, isActive: true })
      : await Content.countDocuments({ isActive: true });
    
    const completedContent = progressRecords.filter(p => p.completed).length;
    const overallProgress = totalContent > 0 
      ? Math.round((completedContent / totalContent) * 100) 
      : 0;
    
    res.json({
      success: true,
      data: {
        progressRecords,
        overallProgress,
        completedContent,
        totalContent
      }
    });
  } catch (error) {
    console.error('Get learning progress error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch learning progress' });
  }
});

// Save overall progress for student (calculated from dashboard)
router.post('/overall-progress', async (req, res) => {
  try {
    const userId = req.userId;
    const { overallProgress } = req.body;
    
    if (overallProgress === undefined || overallProgress === null) {
      return res.status(400).json({ success: false, message: 'Overall progress is required' });
    }
    
    // Validate progress value
    const progressValue = Math.min(100, Math.max(0, Math.round(overallProgress)));
    
    // Update user's overall progress
    const user = await User.findByIdAndUpdate(
      userId,
      {
        overallProgress: progressValue,
        overallProgressUpdatedAt: new Date()
      },
      { new: true }
    );
    
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    
    res.json({
      success: true,
      message: 'Overall progress saved successfully',
      data: {
        overallProgress: user.overallProgress,
        updatedAt: user.overallProgressUpdatedAt
      }
    });
  } catch (error) {
    console.error('Save overall progress error:', error);
    res.status(500).json({ success: false, message: 'Failed to save overall progress' });
  }
});

const MAX_SESSION_MINUTES_PER_DAY = 12 * 60;

function capSessionMinutesPerDay(minutes) {
  const n = Math.round(Number(minutes) || 0);
  return Math.min(MAX_SESSION_MINUTES_PER_DAY, Math.max(0, n));
}

/** Calendar date YYYY-MM-DD (server local timezone). */
function getCalendarDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Save login session time (logged-in time)
router.post('/session-time', async (req, res) => {
  try {
    const userId = req.userId;
    const { date, totalMinutes } = req.body;
    
    if (!date || totalMinutes === undefined) {
      return res.status(400).json({ success: false, message: 'Date and totalMinutes are required' });
    }
    
    const UserSession = (await import('../models/UserSession.js')).default;
    
    // Ensure date is in YYYY-MM-DD format
    const dateKey = date.includes('T') ? date.split('T')[0] : date;
    
    // Find or create session record for this date
    let session = await UserSession.findOne({
      userId: userId,
      date: dateKey
    });
    
    if (session) {
      // Update existing session - use maximum duration (in case of multiple updates)
      const newDuration = capSessionMinutesPerDay(totalMinutes);
      if (newDuration > session.duration) {
        session.duration = newDuration;
        session.endTime = new Date();
        await session.save();
      }
    } else {
      // Create new session record
      const startOfDay = new Date(dateKey);
      startOfDay.setHours(0, 0, 0, 0);
      
      session = new UserSession({
        userId: userId,
        date: dateKey,
        startTime: startOfDay,
        endTime: new Date(),
        duration: capSessionMinutesPerDay(totalMinutes),
      });
      await session.save();
    }
    
    res.json({
      success: true,
      message: 'Session time saved successfully',
      data: session
    });
  } catch (error) {
    console.error('Save session time error:', error);
    res.status(500).json({ success: false, message: 'Failed to save session time' });
  }
});

// Get user's session time data (weekly study time)
router.get('/session-time', async (req, res) => {
  try {
    const userId = req.userId;
    
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }
    
    const UserSession = (await import('../models/UserSession.js')).default;
    
    // Get session records for the last 7 days
    const today = new Date();
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const sessions = await UserSession.find({
      userId: userId,
      date: { $gte: getCalendarDateKey(sevenDaysAgo) }
    }).sort({ date: 1 });
    
    // Format weekly data by day (cap each day to avoid inflated totals)
    const weeklyData = {};
    for (let i = 0; i < 7; i++) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const dateKey = getCalendarDateKey(date);
      const session = sessions.find(s => s.date === dateKey);
      weeklyData[dateKey] = capSessionMinutesPerDay(session ? session.duration || 0 : 0);
    }

    const weeklyTotal = Object.values(weeklyData).reduce((sum, mins) => sum + mins, 0);

    // Get today's session
    const todayKey = getCalendarDateKey(today);
    const todayTotal = capSessionMinutesPerDay(weeklyData[todayKey] || 0);
    
    res.json({
      success: true,
      data: {
        today: todayTotal,
        thisWeek: weeklyTotal,
        weeklyData: weeklyData,
        sessions: sessions
      }
    });
  } catch (error) {
    console.error('Get session time error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch session time' });
  }
});

// Teacher daily work diary — entries from teachers in this student's school (class match preferred)
router.get('/teacher-work-diary', async (req, res) => {
  try {
    const student = await User.findById(req.userId);
    if (!student || !student.assignedAdmin) {
      return res.json({ success: true, data: [] });
    }
    const classNum =
      student.classNumber && student.classNumber !== 'Unassigned'
        ? String(student.classNumber).trim()
        : null;

    const base = { adminId: student.assignedAdmin, isActive: true };
    let teachers = classNum
      ? await Teacher.find({ ...base, assignedClassIds: classNum }).select('_id').lean()
      : [];
    if (!teachers.length) {
      teachers = await Teacher.find(base).select('_id').lean();
    }
    const teacherIds = teachers.map((t) => t._id);
    if (!teacherIds.length) {
      return res.json({ success: true, data: [] });
    }
    const limit = Math.min(parseInt(String(req.query.limit || '40'), 10) || 40, 100);
    const studentClassOid =
      student.assignedClass && mongoose.Types.ObjectId.isValid(String(student.assignedClass))
        ? new mongoose.Types.ObjectId(String(student.assignedClass))
        : null;
    const diaryFilter = { teacherId: { $in: teacherIds } };
    if (studentClassOid) {
      diaryFilter.$or = [
        { classId: studentClassOid },
        { classId: { $exists: false } },
        { classId: null },
      ];
    }
    const entries = await TeacherWorkDiary.find(diaryFilter)
      .sort({ forDate: -1 })
      .limit(limit)
      .populate('teacherId', 'fullName email')
      .populate('classId', 'classNumber section name')
      .lean();
    res.json({ success: true, data: entries });
  } catch (error) {
    console.error('Student teacher-work-diary error:', error);
    res.status(500).json({ success: false, message: 'Failed to load teacher diary' });
  }
});

// Proxy file download for student content URLs (avoids browser CORS issues)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** NCERT / many government PDF hosts block or slow datacenter egress; browser fetch often works. */
function isBrowserDirectPdfHost(hostname) {
  const h = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '');
  if (!h) return false;
  if (h === 'ncert.nic.in' || h.endsWith('.ncert.nic.in')) return true;
  const extra = String(process.env.PDF_PROXY_REDIRECT_HOSTS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/\.$/, ''))
    .filter(Boolean);
  return extra.some((e) => h === e || h.endsWith(`.${e}`));
}

/** When query `url=` is oddly encoded but still embeds NCERT, carve it out. */
function carveNcertUrl(rawUrl) {
  const variants = [];
  variants.push(String(rawUrl || '').trim());
  try {
    variants.push(decodeURIComponent(variants[0]));
  } catch {
    /* noop */
  }
  try {
    variants.push(decodeURIComponent(variants[1] || variants[0]));
  } catch {
    /* noop */
  }
  const re = /https?:\/\/[a-z0-9.-]*ncert\.nic\.in[^\s"'<>)]*/gi;
  for (const v of variants) {
    const m = v.match(re);
    if (m?.[0]) return m[0];
  }
  return '';
}

/**
 * Prefer browser-side fetch — datacenter egress often fails against NCERT.
 * Handles bare NCERT URLs, google viewer wrappers, odd encoding.
 */
function getPdfBrowserBypassTarget(rawUrlInput, unwrapDepth = 0) {
  if (unwrapDepth > 6) return '';
  const rawTrim = typeof rawUrlInput === 'string' ? rawUrlInput.trim() : '';

  /** @type {URL | null} */
  let parsed = null;
  try {
    parsed = new URL(rawTrim);
  } catch {
    parsed = null;
  }

  if (parsed && ['http:', 'https:'].includes(parsed.protocol)) {
    const h = parsed.hostname.replace(/\.$/, '').toLowerCase();
    if (isBrowserDirectPdfHost(h)) {
      return parsed.toString();
    }
    const unwrapViewer =
      h === 'docs.google.com' ||
      h.endsWith('.docs.google.com') ||
      h === 'drive.google.com';
    if (unwrapViewer) {
      const eu =
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('embeddedurl');
      if (eu) {
        const decodedEu = decodeURIComponent(eu.replace(/\+/g, '%20'));
        const inner = getPdfBrowserBypassTarget(decodedEu, unwrapDepth + 1);
        if (inner) return inner;
      }
    }
  }

  const carved = carveNcertUrl(rawTrim);
  if (carved) {
    try {
      const innerParsed = new URL(carved);
      const ih = innerParsed.hostname.replace(/\.$/, '').toLowerCase();
      if (
        ['http:', 'https:'].includes(innerParsed.protocol) &&
        isBrowserDirectPdfHost(ih)
      ) {
        return innerParsed.toString();
      }
    } catch {
      /* noop */
    }
  }

  return '';
}

const PDF_FETCH_TIMEOUT_MS = Math.min(
  Math.max(Number(process.env.PDF_PROXY_FETCH_TIMEOUT_MS) || 55000, 15000),
  120000
);

function downloadWithNodeHttp(targetUrl, timeoutMs = PDF_FETCH_TIMEOUT_MS, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) {
      reject(new Error('Too many redirects while fetching remote file'));
      return;
    }

    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      reject(new Error('Invalid remote URL'));
      return;
    }

    const isHttps = parsed.protocol === 'https:';
    const client = isHttps ? https : http;

    const req = client.request(
      targetUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'application/pdf,application/octet-stream,*/*',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          'User-Agent': 'Mozilla/5.0 Viswam-LMS-PDF-Proxy/1.0',
        },
        timeout: timeoutMs,
        // Prefer IPv4 in production environments where IPv6 routes are flaky.
        family: 4,
      },
      (res) => {
        const statusCode = Number(res.statusCode || 0);
        const location = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(statusCode) && location) {
          const redirectUrl = new URL(location, targetUrl).toString();
          res.resume();
          downloadWithNodeHttp(redirectUrl, timeoutMs, redirectCount + 1).then(resolve).catch(reject);
          return;
        }

        if (statusCode < 200 || statusCode >= 300) {
          res.resume();
          const e = new Error(`Failed to fetch remote file: ${statusCode}`);
          e.status = statusCode;
          reject(e);
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            buffer,
            upstreamType: String(res.headers['content-type'] || 'application/octet-stream'),
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Remote fetch timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function fetchRemoteFileWithRetry(targetUrl, contextLabel) {
  const maxAttempts = 4;
  let lastError = null;
  const timeoutMs = PDF_FETCH_TIMEOUT_MS;
  console.log(`[PDF_PROXY] start ${contextLabel}`, { targetUrl, maxAttempts, timeoutMs });

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'application/pdf,application/octet-stream,*/*',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        const shouldRetry = upstream.status >= 500 || upstream.status === 429;
        if (shouldRetry && attempt < maxAttempts) {
          await wait(500 * attempt);
          continue;
        }
        const message = `Failed to fetch ${contextLabel}: ${upstream.status}`;
        const error = new Error(message);
        error.status = upstream.status;
        throw error;
      }

      const arrayBuffer = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const upstreamType = upstream.headers.get('content-type') || 'application/octet-stream';
      console.log(`[PDF_PROXY] success ${contextLabel}`, {
        targetUrl,
        bytes: buffer.length,
        upstreamType,
        attempt,
      });
      return { buffer, upstreamType };
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      const code = error?.cause?.code || error?.code;
      const msg = error?.message || String(error);
      if (attempt === maxAttempts) {
        console.warn(`[PDF_PROXY] fetch failed (final)`, {
          targetUrl,
          attempt,
          code: code || '',
          message: msg,
        });
      }
      const retryableNetworkError = ['ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'].includes(code);
      const retryableAbort = error?.name === 'AbortError';
      if (retryableNetworkError || retryableAbort) {
        try {
          return await downloadWithNodeHttp(targetUrl, timeoutMs);
        } catch (fallbackError) {
          lastError = fallbackError;
        }
      }
      if (attempt < maxAttempts && (retryableNetworkError || retryableAbort)) {
        await wait(500 * attempt);
        continue;
      }
      break;
    }
  }

  const err = lastError || new Error(`Failed to fetch ${contextLabel}`);
  const c = err?.cause?.code || err?.code;
  const m = String(err?.message || '');
  if (c === 'UND_ERR_CONNECT_TIMEOUT' || m.includes('timeout') || m.includes('Timeout') || err?.name === 'AbortError') {
    err.isUpstreamTimeout = true;
  }
  throw err;
}

const VIDEO_DOWNLOAD_EXT = /\.(mp4|webm|mov|m4v|mkv)$/i;

function videoMimeForPath(filePath) {
  const lower = String(filePath || '').toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.m4v')) return 'video/x-m4v';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  return 'video/mp4';
}

/**
 * Stream a remote video through the proxy, forwarding the client's `Range`.
 * Returns false when the upstream cannot be streamed, so the caller can fall back
 * to the buffered path. Never answers a ranged request with a full 200 body.
 */
async function proxyRemoteVideoWithRange(req, res, targetUrl, downloadFilename) {
  const rangeHeader = String(req.headers.range || '').trim();
  let upstream;
  try {
    upstream = await fetch(targetUrl, {
      headers: {
        Accept: 'video/*,application/octet-stream,*/*',
        ...(rangeHeader ? { Range: rangeHeader } : {}),
      },
    });
  } catch (err) {
    console.warn('[PDF_PROXY] /content-download remote video stream failed', err?.message || err);
    return false;
  }

  if (!upstream.ok || !upstream.body) {
    upstream.body?.cancel?.();
    return false;
  }
  // Upstream ignored the range - fall back rather than hand back a mislabelled body.
  if (rangeHeader && upstream.status !== 206) {
    upstream.body.cancel?.();
    return false;
  }

  res.status(upstream.status === 206 ? 206 : 200);
  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  const upstreamLength = upstream.headers.get('content-length');
  if (upstreamLength) res.setHeader('Content-Length', upstreamLength);
  const upstreamRange = upstream.headers.get('content-range');
  if (upstreamRange) res.setHeader('Content-Range', upstreamRange);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${String(downloadFilename || 'video.mp4').replace(/"/g, '')}"`,
  );
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.removeHeader('X-Frame-Options');

  console.log('[PDF_PROXY] /content-download remote video stream', {
    status: upstream.status,
    range: rangeHeader,
    bytes: upstreamLength || '',
  });

  await new Promise((resolve, reject) => {
    const body = Readable.fromWeb(upstream.body);
    body.on('error', reject);
    body.on('end', resolve);
    res.on('close', () => body.destroy());
    body.pipe(res);
  });
  return true;
}

router.get('/content-download', async (req, res) => {
  try {
    const { url, filename } = req.query;
    console.log('[PDF_PROXY] /content-download request', {
      url: typeof url === 'string' ? url : '',
      filename: typeof filename === 'string' ? filename : '',
      userId: req.userId || '',
      hasTokenQuery: !!(req.query.token && typeof req.query.token === 'string'),
    });
    if (!url || typeof url !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Missing required url query parameter'
      });
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid download URL'
      });
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return res.status(400).json({
        success: false,
        message: 'Only HTTP/HTTPS download URLs are supported'
      });
    }

    const bypassDl = getPdfBrowserBypassTarget(url);
    if (bypassDl) {
      console.log('[PDF_PROXY] /content-download 302 → browser (allowlisted)', {
        target: bypassDl.slice(0, 120),
      });
      return res.redirect(302, bypassDl);
    }

    const { readLocalUploadBuffer, localPathFromFileUrl } = await import(
      '../utils/contentFileSize.js'
    );

    // Videos stream straight off disk with real 206 support. Buffering a multi-GB
    // lesson would blow up memory, and answering a `Range` request with a full 200
    // body silently corrupts a resumed device download (expo-file-system appends the
    // response to the bytes already saved) - that is what made offline videos glitch
    // and mis-scrub after a seek.
    const streamablePath = localPathFromFileUrl(url);
    if (streamablePath) {
      const stat = await fs.promises.stat(streamablePath).catch(() => null);
      const isStreamable =
        stat?.isFile() && stat.size > 0 && VIDEO_DOWNLOAD_EXT.test(streamablePath);
      if (isStreamable) {
        const { streamLocalFileWithRange } = await import('../utils/httpRange.js');
        const safeFilename =
          typeof filename === 'string' && filename.trim()
            ? filename.trim()
            : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'video.mp4');
        res.setHeader(
          'Content-Disposition',
          `inline; filename="${safeFilename.replace(/"/g, '')}"`,
        );
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.removeHeader('X-Frame-Options');
        console.log('[PDF_PROXY] /content-download local video stream', {
          bytes: stat.size,
          range: req.headers.range || '',
          filename: safeFilename,
        });
        return streamLocalFileWithRange(req, res, streamablePath, {
          contentType: videoMimeForPath(streamablePath),
          size: stat.size,
        });
      }
    }

    const localFile = await readLocalUploadBuffer(url);
    if (localFile) {
      const safeFilename = typeof filename === 'string' && filename.trim()
        ? filename.trim()
        : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'download');
      const isPdf =
        localFile.upstreamType.toLowerCase().includes('application/pdf') ||
        (localFile.buffer.length >= 4 &&
          localFile.buffer.subarray(0, 4).toString('ascii') === '%PDF');
      res.setHeader('Content-Type', isPdf ? 'application/pdf' : localFile.upstreamType);
      res.setHeader(
        'Content-Disposition',
        `${isPdf ? 'inline' : 'attachment'}; filename="${safeFilename.replace(/"/g, '')}"`,
      );
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.removeHeader('X-Frame-Options');
      console.log('[PDF_PROXY] /content-download local file', {
        bytes: localFile.buffer.length,
        upstreamType: localFile.upstreamType,
        filename: safeFilename,
      });
      return res.send(localFile.buffer);
    }
    const { isBunnyCdnUrl } = await import('../services/bunnyOttService.js');
    if (localPathFromFileUrl(url) && !isBunnyCdnUrl(url)) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message:
          'File is missing on the server. Re-upload it in Content Studio (Super Admin → Paths / OTT Studio).',
      });
    }

    const requestFilename =
      typeof filename === 'string' && filename.trim()
        ? filename.trim()
        : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'download');

    // Remote videos (Bunny CDN and friends) stream through with the range intact.
    if (
      VIDEO_DOWNLOAD_EXT.test(parsedUrl.pathname) ||
      VIDEO_DOWNLOAD_EXT.test(requestFilename)
    ) {
      const streamed = await proxyRemoteVideoWithRange(req, res, url, requestFilename);
      if (streamed) return;
      if (res.headersSent) return;
    }

    const { buffer, upstreamType } = await fetchRemoteFileWithRetry(url, 'download file');
    const looksLikePdf = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    const isPdf = looksLikePdf || upstreamType.toLowerCase().includes('application/pdf');
    const safeFilename = typeof filename === 'string' && filename.trim()
      ? filename.trim()
      : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'download');
    const isVideo =
      /\.(mp4|webm|mov|m4v|mkv)$/i.test(safeFilename) ||
      upstreamType.toLowerCase().startsWith('video/');

    res.setHeader('Content-Type', isPdf ? 'application/pdf' : upstreamType);
    res.setHeader(
      'Content-Disposition',
      `${isPdf || isVideo ? 'inline' : 'attachment'}; filename="${safeFilename.replace(/"/g, '')}"`,
    );
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.removeHeader('X-Frame-Options');
    console.log('[PDF_PROXY] /content-download response', {
      status: 200,
      isPdf,
      upstreamType,
      bytes: buffer.length,
      filename: safeFilename,
    });
    res.send(buffer);
  } catch (error) {
    const isTimeout = error?.isUpstreamTimeout || String(error?.message || '').toLowerCase().includes('timeout');
    if (isTimeout) {
      console.warn('Student content-download proxy: upstream timeout', { message: error?.message });
    } else {
      console.error('Student content-download proxy error:', error);
    }
    // A streamed response has already committed its headers - just drop the socket.
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const statusCode = error?.status && Number.isInteger(error.status)
      ? error.status
      : isTimeout
        ? 504
        : 500;
    res.status(statusCode).json({
      success: false,
      code: isTimeout ? 'UPSTREAM_TIMEOUT' : undefined,
      message: isTimeout
        ? 'The document host took too long to respond. Try again later or open the file in a new tab.'
        : statusCode === 500
          ? 'Failed to download file'
          : `Failed to download file: ${statusCode}`,
    });
  }
});

// Proxy file preview for student content URLs (inline rendering in iframe/object)
router.get('/content-preview', async (req, res) => {
  try {
    const { url, filename } = req.query;
    console.log('[PDF_PROXY] /content-preview request', {
      url: typeof url === 'string' ? url : '',
      filename: typeof filename === 'string' ? filename : '',
      userId: req.userId || '',
      hasTokenQuery: !!(req.query.token && typeof req.query.token === 'string'),
    });
    if (!url || typeof url !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Missing required url query parameter'
      });
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return res.status(400).json({
        success: false,
        message: 'Invalid preview URL'
      });
    }

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return res.status(400).json({
        success: false,
        message: 'Only HTTP/HTTPS preview URLs are supported'
      });
    }

    const bypass = getPdfBrowserBypassTarget(url);
    if (bypass) {
      console.log('[PDF_PROXY] /content-preview 302 → browser', {
        host: parsedUrl.hostname,
        bypassPreview: bypass.slice(0, 120),
      });
      return res.redirect(302, bypass);
    }

    const { readLocalUploadBuffer, localPathFromFileUrl } = await import('../utils/contentFileSize.js');
    const localFile = await readLocalUploadBuffer(url);
    if (localFile) {
      const safeFilename = typeof filename === 'string' && filename.trim()
        ? filename.trim()
        : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'preview');
      const isPdf =
        localFile.upstreamType.toLowerCase().includes('application/pdf') ||
        (localFile.buffer.length >= 4 &&
          localFile.buffer.subarray(0, 4).toString('ascii') === '%PDF');
      res.setHeader('Content-Type', isPdf ? 'application/pdf' : localFile.upstreamType);
      res.setHeader('X-Source-Content-Type', localFile.upstreamType);
      res.setHeader('X-Pdf-Validated', isPdf ? '1' : '0');
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename.replace(/"/g, '')}"`);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.removeHeader('X-Frame-Options');
      console.log('[PDF_PROXY] /content-preview local file', {
        bytes: localFile.buffer.length,
        upstreamType: localFile.upstreamType,
        filename: safeFilename,
      });
      return res.send(localFile.buffer);
    }

    if (localPathFromFileUrl(url)) {
      return res.status(404).json({
        success: false,
        code: 'FILE_NOT_FOUND',
        message:
          'File is missing on the server. Re-upload it in Content Studio (Super Admin → Paths / OTT Studio).',
      });
    }

    const { buffer, upstreamType } = await fetchRemoteFileWithRetry(url, 'preview file');
    const looksLikePdf = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    const isPdf = looksLikePdf || upstreamType.toLowerCase().includes('application/pdf');
    const safeFilename = typeof filename === 'string' && filename.trim()
      ? filename.trim()
      : decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'preview');

    res.setHeader('Content-Type', isPdf ? 'application/pdf' : upstreamType);
    res.setHeader('X-Source-Content-Type', upstreamType);
    res.setHeader('X-Pdf-Validated', isPdf ? '1' : '0');
    res.setHeader('Content-Disposition', `inline; filename="${safeFilename.replace(/"/g, '')}"`);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.removeHeader('X-Frame-Options');
    console.log('[PDF_PROXY] /content-preview response', {
      status: 200,
      isPdf,
      upstreamType,
      bytes: buffer.length,
      filename: safeFilename,
    });
    res.send(buffer);
  } catch (error) {
    const isTimeout = error?.isUpstreamTimeout || String(error?.message || '').toLowerCase().includes('timeout');
    if (isTimeout) {
      console.warn('Student content-preview proxy: upstream timeout', {
        message: error?.message,
      });
    } else {
      console.error('Student content-preview proxy error:', error);
    }
    const statusCode = error?.status && Number.isInteger(error.status)
      ? error.status
      : isTimeout
        ? 504
        : 500;
    res.status(statusCode).json({
      success: false,
      code: isTimeout ? 'UPSTREAM_TIMEOUT' : undefined,
      message: isTimeout
        ? 'The document host took too long to respond. Try opening the original link, or use Download.'
        : statusCode === 500
          ? 'Failed to preview file'
          : `Failed to preview file: ${statusCode}`,
    });
  }
});

router.use('/omr', requireSchoolOmrAccess);
router.get('/omr/results', listStudentOmrResults);
router.get('/omr/assessments', listStudentOmrAssessments);
router.get('/omr/assessments/:id/leaderboard', getStudentOmrLeaderboard);

export default router;
