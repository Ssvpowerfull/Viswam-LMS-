import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Video from '../models/Video.js';
import Assessment from '../models/Assessment.js';
import Exam from '../models/Exam.js';
import Question from '../models/Question.js';
import ExamResult from '../models/ExamResult.js';
import Class from '../models/Class.js';
import Subject from '../models/Subject.js';
import Content from '../models/Content.js';
import RiskAnalysisReport from '../models/RiskAnalysisReport.js';
import { getExplicitTeacherSubjectObjectIds } from '../utils/teacherSubjectScope.js';
import { isValidSchoolBoard, normalizeSchoolBoard } from '../constants/boards.js';
import { processTeacherCsvUpload } from '../services/teacherCsvImport.js';
import {
  processStudentCsvUpload,
  getOrCreateClassForAdmin,
  parseClassAndSection,
} from '../services/studentCsvImport.js';
import {
  isValidOptionalPhoneTenDigits,
  normalizePhoneTenDigits,
} from '../services/schoolService.js';
import School from '../models/School.js';
import { validateStudentProductAssignments } from '../services/studentAssignments.js';
import { invalidateStudentDashboardBootstrapCache } from '../services/student-dashboard-bootstrap.js';
import {
  NO_SCHOOL_PRODUCTS_MESSAGE,
  resolveAdminLicensedProductCode,
} from '../services/adminProductLicense.js';

/** Fields required when resolving school product for student/teacher creation */
const ADMIN_SCHOOL_CONTEXT_SELECT =
  'board schoolName role fullName email primaryProductCode productCodes productAssignments schoolId';

function personWantsAbacus(body = {}) {
  if (body.abacusEnabled === false || body.abacusEnabled === 'false') return false;
  if (body.abacusEnabled === true || body.abacusEnabled === 'true') return true;
  const category = String(body.category || body.abacusCategory || '').trim();
  const level = String(body.level || body.abacusLevel || '').trim();
  return Boolean(category && level);
}

import {
  formatAdminSubject,
  syncSubjectClassIds,
  syncClassSectionSubjects,
  syncSubjectTeacher,
  isCatalogStyleSubjectName,
  filterCatalogSubjectsWithCleanSibling,
  dedupeAdminSubjectsByPlainName,
  dedupeFormattedSubjectsByExactName,
} from '../utils/subjectClassRelations.js';
import { resolveSubjectContentIds } from '../utils/resolveSubjectContentIds.js';
import { getClassScheduleAndRoomMap } from '../utils/teacherClassSchedule.js';

const buildSafeAppendQuestionPipeline = (questionId) => [
  {
    $set: {
      questions: { $cond: [{ $isArray: '$questions' }, '$questions', []] },
    },
  },
  {
    $set: {
      questions: { $concatArrays: ['$questions', [questionId]] },
      totalQuestions: { $add: [{ $ifNull: ['$totalQuestions', 0] }, 1] },
    },
  },
];

const buildSafeRemoveQuestionPipeline = (questionId) => [
  {
    $set: {
      questions: { $cond: [{ $isArray: '$questions' }, '$questions', []] },
    },
  },
  {
    $set: {
      questions: {
        $filter: {
          input: '$questions',
          as: 'existingQuestionId',
          cond: { $ne: ['$$existingQuestionId', questionId] },
        },
      },
      totalQuestions: {
        $max: [0, { $subtract: [{ $ifNull: ['$totalQuestions', 0] }, 1] }]
      },
    },
  },
];

// Admin Dashboard Stats
export const getAdminDashboardStats = async (req, res) => {
  try {
    const adminId = req.adminId;
    
    // Get admin to find their board (use lean for faster query)
    const admin = await User.findById(adminId).select('board').lean();
    const adminBoard = admin?.board;
    
    // Build filter based on user role
    const filter = adminId ? { adminId } : {};
    const userFilter = adminId ? { assignedAdmin: adminId } : {};
    const classFilter = adminId ? { assignedAdmin: adminId, isActive: true } : { isActive: true };
    
    // Build content filter based on admin's board
    const contentFilter = adminBoard ? { board: adminBoard, isActive: true } : { isActive: true };
    
    const [
      totalStudents,
      totalTeachers,
      totalVideos,
      totalAssessments,
      totalExams,
      activeUsers,
      totalClasses,
      totalQuizzes,
      totalContent
    ] = await Promise.all([
      User.countDocuments({ role: 'student', ...userFilter }),
      Teacher.countDocuments(filter),
      Video.countDocuments(filter),
      Assessment.countDocuments(filter),
      Exam.countDocuments(filter),
      User.countDocuments({ 
        role: 'student', 
        isActive: true, 
        ...userFilter 
      }),
      Class.countDocuments(classFilter),
      Assessment.countDocuments({ ...filter, isPublished: true }),
      adminBoard ? Content.countDocuments(contentFilter) : Promise.resolve(0)
    ]);
    
    res.json({
      success: true,
      data: {
        totalStudents,
        totalTeachers,
        totalVideos,
        totalAssessments,
        totalExams,
        activeUsers,
        totalClasses,
        totalQuizzes,
        totalContent
      }
    });
  } catch (error) {
    console.error('Admin dashboard stats error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch dashboard stats' });
  }
};

// Student Management
export const getStudents = async (req, res) => {
  try {
    const adminId = req.adminId;
    const filter = adminId ? { assignedAdmin: adminId } : {};
    
    const students = await User.find({ 
      role: 'student', 
      ...filter 
    })
    .select('-password')
    .populate('assignedClass', 'name classNumber section description')
    .sort({ createdAt: -1 })
    .limit(1000); // Reasonable limit
    // Note: lean() removed to maintain populate() functionality
    
    res.json({
      success: true,
      data: students
    });
  } catch (error) {
    console.error('Get students error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch students' });
  }
};

export const createStudent = async (req, res) => {
  try {
    const {
      username: rawUsername,
      email,
      password,
      fullName,
      classNumber,
      phone,
      section: rawSection,
      productCode: rawProductCode,
      rollNumber: rawRollNumber,
    } = req.body;
    
    // Get admin ID from request (set by extractAdminId middleware)
    // Try multiple sources: req.adminId, req.userId, req.user.id, req.user._id
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id || req.user?.userId;
    
    // Debug logging
    console.log('createStudent - req.adminId:', req.adminId);
    console.log('createStudent - req.userId:', req.userId);
    console.log('createStudent - req.user:', req.user);
    console.log('createStudent - adminId to use:', adminId);
    console.log('createStudent - adminId type:', typeof adminId);
    
    if (!adminId) {
      console.error('createStudent - No admin ID found in request');
      return res.status(401).json({ 
        success: false, 
        message: 'Admin ID not found. Please ensure you are authenticated as an admin. Try logging out and logging back in.' 
      });
    }
    
    const { normalizeLoginId, isValidUsername, buildAccountLookupFilter, normalizeOptionalContactEmail } =
      await import('../utils/loginIdentity.js');
    const username = normalizeLoginId(rawUsername || email);
    const contactEmail = normalizeOptionalContactEmail(email);

    const plainPassword = String(password || '').trim();
    if (!fullName || !username || !classNumber) {
      return res.status(400).json({
        success: false,
        message: 'Full name, username, and class number are required',
      });
    }
    if (!isValidUsername(username)) {
      return res.status(400).json({
        success: false,
        message: 'Username must be 3–40 characters (letters, numbers, . _ -)',
      });
    }
    if (!plainPassword || plainPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password is required and must be at least 6 characters',
      });
    }
    
    // Get admin to inherit board and school
    // Try to find admin by ID (MongoDB ObjectId or string)
    let admin = null;
    try {
      // Try as ObjectId first
      if (mongoose.Types.ObjectId.isValid(adminId)) {
        admin = await User.findById(adminId).select(ADMIN_SCHOOL_CONTEXT_SELECT);
      } else {
        // If not valid ObjectId, try finding by email or other field
        console.log('adminId is not a valid ObjectId, trying alternative lookup');
        admin = await User.findOne({ 
          $or: [
            { _id: adminId },
            { email: req.user?.email }
          ]
        }).select(ADMIN_SCHOOL_CONTEXT_SELECT);
      }
    } catch (dbError) {
      console.error('Database error finding admin:', dbError);
      return res.status(500).json({ 
        success: false, 
        message: 'Database error while finding admin' 
      });
    }
    
    console.log('createStudent - Found admin:', admin ? { 
      id: admin._id, 
      role: admin.role, 
      board: admin.board,
      email: admin.email,
      fullName: admin.fullName
    } : 'null');
    
    if (!admin) {
      return res.status(404).json({ 
        success: false, 
        message: `Admin not found with ID: ${adminId}. Please ensure you are logged in as an admin.` 
      });
    }
    
    if (admin.role !== 'admin') {
      return res.status(403).json({ 
        success: false, 
        message: `User with ID ${adminId} is not an admin. Role: ${admin.role}. Please log in as an admin.` 
      });
    }

    const productCode = await resolveAdminLicensedProductCode(admin, rawProductCode);

    if (!productCode) {
      return res.status(400).json({
        success: false,
        message: NO_SCHOOL_PRODUCTS_MESSAGE,
      });
    }

    const studentLookup = buildAccountLookupFilter(username);
    const existingStudent = studentLookup ? await User.findOne(studentLookup) : null;
    if (existingStudent) {
      return res.status(400).json({
        success: false,
        message: 'Student with this username already exists',
      });
    }

    if (contactEmail) {
      const emailTaken = await User.findOne({ email: contactEmail, role: 'student' });
      if (emailTaken) {
        return res.status(400).json({
          success: false,
          message: 'A student with this contact email already exists',
        });
      }
    }
    
    const hashedPassword = await bcrypt.hash(plainPassword, 12);

    const { classNumber: parsedClass, section } = parseClassAndSection(
      classNumber,
      rawSection
    );
    const validAdminId = mongoose.Types.ObjectId.isValid(adminId)
      ? new mongoose.Types.ObjectId(String(adminId))
      : admin._id;

    let assignedClass = null;
    if (parsedClass && parsedClass !== 'Unassigned') {
      assignedClass = await getOrCreateClassForAdmin(
        admin,
        validAdminId,
        parsedClass,
        section,
        productCode,
      );
    }

    if (assignedClass?._id) {
      const { assertCanEnrollStudentInClass } = await import(
        '../services/productLicenseService.js'
      );
      await assertCanEnrollStudentInClass(validAdminId, assignedClass._id, productCode);
    } else {
      return res.status(400).json({
        success: false,
        message: 'Class is required. Students must be added to a licensed class.',
      });
    }

    const studentProductAssignments = req.body.productAssignments === undefined
      ? undefined
      : await validateStudentProductAssignments(validAdminId, req.body.productAssignments);
    const newStudent = new User({
      username,
      email: contactEmail,
      password: hashedPassword,
      fullName: String(fullName).trim(),
      classNumber: parsedClass || String(classNumber).trim(),
      phone: normalizePhoneTenDigits(phone),
      rollNumber: rawRollNumber != null ? String(rawRollNumber).trim() : '',
      role: 'student',
      board: admin.board,
      primaryProductCode: productCode,
      licensedProductCode: productCode,
      studentProductAssignments,
      schoolId: admin.schoolId || null,
      schoolName: admin.schoolName || '',
      isActive: true,
      assignedAdmin: validAdminId,
      assignedClass: assignedClass?._id,
    });

    await newStudent.save();

    const adminHasAbacus = (admin.productCodes || []).some((c) =>
      /abacus/i.test(String(c || '').trim()),
    );
    const abacusCategory = String(req.body.category || req.body.abacusCategory || '').trim();
    const abacusLevel = String(req.body.level || req.body.abacusLevel || '').trim();
    if (adminHasAbacus && personWantsAbacus(req.body)) {
      if (!abacusCategory || !abacusLevel) {
        await User.findByIdAndDelete(newStudent._id);
        return res.status(400).json({
          success: false,
          message: 'Abacus category and level are required when Abacus access is enabled',
        });
      }
      try {
        const { syncLmsPersonToAbacus } = await import('../services/abacusService.js');
        await syncLmsPersonToAbacus(validAdminId, 'student', {
          fullName: String(fullName).trim(),
          username,
          password: plainPassword,
          phone: normalizePhoneTenDigits(phone),
          className: parsedClass || String(classNumber).trim(),
          category: abacusCategory,
          level: abacusLevel,
        });
      } catch (abacusErr) {
        await User.findByIdAndDelete(newStudent._id);
        return res.status(400).json({
          success: false,
          message: abacusErr.message || 'Failed to configure Abacus access for this student',
        });
      }
    }
    
    res.status(201).json({
      success: true,
      message: 'Student created successfully',
      data: {
        id: newStudent._id,
        email: newStudent.email,
        fullName: newStudent.fullName,
        classNumber: newStudent.classNumber,
        phone: newStudent.phone,
        board: newStudent.board,
        schoolName: newStudent.schoolName,
        isActive: newStudent.isActive
      }
    });
  } catch (error) {
    console.error('Create student error:', error);
    const message = error?.message || 'Failed to create student';
    const isClient =
      /product|license|class is full|licensed|book/i.test(message) ||
      message.includes('required');
    res.status(isClient ? 400 : 500).json({ success: false, message });
  }
};

export const updateStudent = async (req, res) => {
  try {
    const { id } = req.params;
    const { fullName, classNumber, phone, isActive, category, level, rollNumber } = req.body;
    const adminId = req.adminId;

    // Build update filter
    const filter = { _id: id, role: 'student' };
    if (adminId) {
      filter.assignedAdmin = adminId;
    }

    const update = { fullName, classNumber, phone, isActive };
    if (rollNumber != null) update.rollNumber = String(rollNumber).trim();
    if (req.body.productAssignments !== undefined) {
      const student = await User.findOne(filter).select('assignedAdmin').lean();
      if (!student) return res.status(404).json({ success: false, message: 'Student not found or access denied' });
      update.studentProductAssignments = await validateStudentProductAssignments(student.assignedAdmin, req.body.productAssignments);
    }

    const updatedStudent = await User.findOneAndUpdate(
      filter,
      update,
      { new: true }
    ).select('-password');
    
    if (!updatedStudent) {
      return res.status(404).json({ 
        success: false, 
        message: 'Student not found or access denied' 
      });
    }

    invalidateStudentDashboardBootstrapCache(updatedStudent._id);

    if (adminId) {
      const wantsAbacus = personWantsAbacus(req.body);
      if (req.body.abacusEnabled === false || req.body.abacusEnabled === 'false') {
        const { revokeLmsPersonAbacusAccess } = await import('../services/abacusService.js');
        await revokeLmsPersonAbacusAccess(adminId, 'student', updatedStudent.username);
      } else if (wantsAbacus && category && level) {
        const { patchLmsPersonAbacusAccess } = await import('../services/abacusService.js');
        const syncPassword = String(req.body.password || req.body.abacusSyncPassword || '').trim();
        await patchLmsPersonAbacusAccess(adminId, 'student', {
          lmsUserId: updatedStudent._id,
          username: updatedStudent.username,
          fullName: updatedStudent.fullName,
          phone: updatedStudent.phone,
          className: updatedStudent.classNumber,
          category,
          level,
          password: syncPassword || undefined,
        });
      }
    }
    
    res.json({
      success: true,
      message: 'Student updated successfully',
      data: updatedStudent
    });
  } catch (error) {
    console.error('Update student error:', error);
    const message = error?.message || 'Failed to update student';
    const isClient = error.status === 400 || /required|Abacus|username|password/i.test(message);
    res.status(isClient ? 400 : 500).json({ success: false, message });
  }
};

export const deleteStudent = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: id, role: 'student' };
    if (adminId) {
      filter.assignedAdmin = adminId;
    }
    
    const deletedStudent = await User.findOneAndDelete(filter);
    
    if (!deletedStudent) {
      return res.status(404).json({ 
        success: false, 
        message: 'Student not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Student deleted successfully'
    });
  } catch (error) {
    console.error('Delete student error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete student' });
  }
};

// Teacher Management
export const getTeachers = async (req, res) => {
  try {
    const adminId = req.adminId;
    const filter = adminId ? { adminId } : {};
    
    const teachers = await Teacher.find(filter)
      .populate({
        path: 'subjects',
        match: { isActive: true },
        select: 'name description isActive',
      })
      .select('-password')
      .sort({ createdAt: -1 })
      .limit(500) // Reasonable limit
      .lean(); // Faster, returns plain objects

    const { enrichTeacherListWithProductLabels } = await import(
      '../services/teacherProductScope.js'
    );
    const enrichedTeachers = await enrichTeacherListWithProductLabels(teachers);
    
    // Transform the data to match frontend expectations
    const transformedTeachers = enrichedTeachers.map(teacher => ({
      _id: teacher._id,
      id: teacher._id,
      fullName: teacher.fullName,
      username: teacher.username || '',
      email: teacher.email || '',
      phone: teacher.phone,
      department: teacher.department,
      productsLabel: teacher.productsLabel,
      productNames: teacher.productNames || [],
      qualifications: teacher.qualifications,
      subjects: (teacher.subjects || []).filter(
        (s) => s != null && s._id && s.isActive !== false
      ),
      assignedClassIds: (teacher.assignedClassIds || []).map(String),
      productAssignments: teacher.productAssignments || [],
      assignments: teacher.assignments || [],
      role: teacher.role,
      isActive: teacher.isActive,
      createdAt: teacher.createdAt,
      updatedAt: teacher.updatedAt
    }));
    
    res.json(transformedTeachers);
  } catch (error) {
    console.error('Get teachers error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch teachers' });
  }
};

const SUPER_ADMIN_ONLY_TEACHER_MESSAGE =
  'Teachers can only be created by the platform super admin. Contact your super admin to add teacher accounts.';

function assertSuperAdminCanCreateTeachers(req, res) {
  if (req.user?.role === 'admin') {
    res.status(403).json({ success: false, message: SUPER_ADMIN_ONLY_TEACHER_MESSAGE });
    return false;
  }
  return true;
}

export const createTeacher = async (req, res) => {
  try {
    if (!assertSuperAdminCanCreateTeachers(req, res)) return;

    const {
      username: rawUsername,
      email,
      password,
      fullName,
      phone,
      department,
      qualifications,
      subjects,
      productAssignments: rawProductAssignments,
    } = req.body;
    
    // Get admin ID from request (set by extractAdminId middleware)
    // Try multiple sources: req.adminId, req.userId, req.user.id, req.user._id
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id || req.user?.userId;
    
    // Debug logging
    console.log('createTeacher - req.adminId:', req.adminId);
    console.log('createTeacher - req.userId:', req.userId);
    console.log('createTeacher - req.user:', req.user);
    console.log('createTeacher - adminId to use:', adminId);
    console.log('createTeacher - Request body:', { email, fullName, department, subjectsCount: subjects?.length });
    
    if (!adminId) {
      console.error('createTeacher - No admin ID found in request');
      return res.status(401).json({ 
        success: false, 
        message: 'Admin ID not found. Please ensure you are authenticated as an admin. Try logging out and logging back in.' 
      });
    }
    
    const {
      normalizeTeacherProductAssignments,
      validateTeacherProductAssignments,
      provisionClassesForTeacherProducts,
      syncTeacherLegacyFieldsFromProducts,
    } = await import('../services/teacherProductScope.js');

    const productRows = normalizeTeacherProductAssignments(rawProductAssignments);
    const hasSubjects = Array.isArray(subjects) && subjects.length > 0;
    const hasProducts = productRows.length > 0;
    const productNameField = String(
      department || req.body.productName || req.body.product_name || '',
    ).trim();

    console.log('createTeacher - productAssignments:', {
      rawCount: Array.isArray(rawProductAssignments) ? rawProductAssignments.length : 0,
      normalizedCount: productRows.length,
      productNameField,
    });

    const {
      normalizeLoginId,
      isValidUsername,
      buildAccountLookupFilter,
      normalizeOptionalContactEmail,
      isValidOptionalContactEmail,
      purgeEmptyContactEmails,
      ensureTeacherContactEmailIndex,
    } = await import('../utils/loginIdentity.js');
    const username = normalizeLoginId(rawUsername);
    const contactEmail = normalizeOptionalContactEmail(email);

    if (!isValidOptionalContactEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Contact email is optional — enter a valid email or leave blank',
      });
    }

    if (!contactEmail) {
      await ensureTeacherContactEmailIndex(Teacher);
    }

    if (!fullName || !username) {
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

    if (!hasSubjects && !hasProducts) {
      return res.status(400).json({
        success: false,
        message:
          'Assign at least one product: enable a class/level and pick subjects or categories.',
      });
    }

    if (!productNameField && !hasProducts) {
      return res.status(400).json({
        success: false,
        message: 'Product name is required when no product assignment is provided.',
      });
    }

    const passwordValue = String(password || '').trim();
    if (!passwordValue || passwordValue.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password is required (minimum 6 characters)',
      });
    }

    if (!isValidOptionalPhoneTenDigits(phone)) {
      return res.status(400).json({
        success: false,
        message: 'Phone must be exactly 10 digits, or left empty',
      });
    }
    
    const teacherLookup = buildAccountLookupFilter(username);
    const existingTeacher = teacherLookup ? await Teacher.findOne(teacherLookup) : null;
    if (existingTeacher) {
      return res.status(400).json({
        success: false,
        message: 'Teacher with this username already exists',
      });
    }

    if (contactEmail) {
      const emailTaken = await Teacher.findOne({ email: contactEmail });
      if (emailTaken) {
        return res.status(400).json({
          success: false,
          message: 'A teacher with this contact email already exists',
        });
      }
    }
    
    // Get admin details to get school and board
    // Try to find admin by ID (MongoDB ObjectId or string)
    let admin = null;
    try {
      // Try as ObjectId first
      if (mongoose.Types.ObjectId.isValid(adminId)) {
        admin = await User.findById(adminId).select('schoolName board role fullName email productCodes');
      } else {
        // If not valid ObjectId, try finding by email or other field
        console.log('adminId is not a valid ObjectId, trying alternative lookup');
        admin = await User.findOne({ 
          $or: [
            { _id: adminId },
            { email: req.user?.email }
          ]
        }).select('schoolName board role fullName email productCodes');
      }
    } catch (dbError) {
      console.error('Database error finding admin:', dbError);
      return res.status(500).json({ 
        success: false, 
        message: 'Database error while finding admin' 
      });
    }
    
    console.log('createTeacher - Found admin:', admin ? { 
      id: admin._id, 
      role: admin.role, 
      board: admin.board,
      schoolName: admin.schoolName,
      email: admin.email
    } : 'null');
    
    if (!admin) {
      return res.status(404).json({ 
        success: false, 
        message: `Admin not found with ID: ${adminId}. Please ensure you are logged in as an admin.` 
      });
    }
    
    if (admin.role !== 'admin') {
      return res.status(403).json({ 
        success: false, 
        message: `User with ID ${adminId} is not an admin. Role: ${admin.role}. Please log in as an admin.` 
      });
    }
    
    const hashedPassword = await bcrypt.hash(passwordValue, 12);
    
    // Ensure adminId is a valid ObjectId
    let validAdminId = adminId;
    if (!mongoose.Types.ObjectId.isValid(adminId)) {
      // If adminId is not valid, use the admin's _id from database
      validAdminId = admin._id;
    } else {
      // Convert string to ObjectId if needed
      validAdminId = new mongoose.Types.ObjectId(adminId);
    }
    
    const adminBoardUpper = admin.board ? String(admin.board).toUpperCase().trim() : '';
    const teacherBoard =
      adminBoardUpper && isValidSchoolBoard(adminBoardUpper) ? adminBoardUpper : 'ASLI_EXCLUSIVE_SCHOOLS';
    
    console.log('createTeacher - Creating teacher with:', {
      email,
      fullName,
      department,
      school: admin.schoolName || '',
      board: teacherBoard,
      adminId: validAdminId,
      subjectsCount: subjects?.length
    });
    
    let resolvedDepartment = productNameField;
    if (!resolvedDepartment && hasProducts) {
      try {
        const Product = (await import('../models/Product.js')).default;
        const { normalizeProductCode } = await import('../constants/products.js');
        const code = normalizeProductCode(productRows[0]?.productCode);
        const productDoc = code
          ? await Product.findOne({ code }).select('name').lean()
          : null;
        resolvedDepartment = productDoc?.name || code || '';
      } catch {
        resolvedDepartment = productRows[0]?.productCode || '';
      }
    }

    // Create new teacher — omit email when blank (sparse unique index; never store '')
    const newTeacher = new Teacher({
      username,
      ...(contactEmail ? { email: contactEmail } : {}),
      password: hashedPassword,
      fullName,
      phone: normalizePhoneTenDigits(phone || ''),
      department: resolvedDepartment,
      school: admin.schoolName || '',
      board: teacherBoard,
      qualifications: qualifications || '',
      subjects: subjects || [],
      role: 'teacher',
      isActive: true,
      adminId: validAdminId,
    });
    
    const saveNewTeacher = async () => {
      try {
        await newTeacher.save();
      } catch (saveErr) {
        if (saveErr?.code === 11000 && saveErr.keyPattern?.email && !contactEmail) {
          await ensureTeacherContactEmailIndex(Teacher);
          newTeacher.email = undefined;
          await newTeacher.save();
          return;
        }
        throw saveErr;
      }
    };

    // Check the licence before saving, so a refused teacher leaves no half-created account (N-1)
    if (hasProducts) await validateTeacherProductAssignments(validAdminId, productRows);

    await saveNewTeacher();
    console.log('createTeacher - Teacher saved successfully:', newTeacher._id);

    if (hasProducts) {
      await provisionClassesForTeacherProducts(validAdminId, productRows);
      await syncTeacherLegacyFieldsFromProducts(newTeacher, productRows);
      await newTeacher.save();

      for (const subjectId of newTeacher.subjects || []) {
        await syncSubjectTeacher(subjectId, newTeacher._id, validAdminId);
      }
    }

    const adminHasAbacus = (admin.productCodes || []).some((c) =>
      /abacus/i.test(String(c || '').trim()),
    );
    const abacusCategory = String(req.body.category || req.body.abacusCategory || '').trim();
    const abacusLevel = String(req.body.level || req.body.abacusLevel || '').trim();
    if (adminHasAbacus && personWantsAbacus(req.body)) {
      if (!abacusCategory || !abacusLevel) {
        await Teacher.findByIdAndDelete(newTeacher._id);
        return res.status(400).json({
          success: false,
          message: 'Abacus category and level are required when Abacus access is enabled',
        });
      }
      try {
        const { syncLmsPersonToAbacus } = await import('../services/abacusService.js');
        await syncLmsPersonToAbacus(validAdminId, 'teacher', {
          fullName,
          username,
          password: passwordValue,
          phone: normalizePhoneTenDigits(phone || ''),
          category: abacusCategory,
          level: abacusLevel,
        });
      } catch (abacusErr) {
        await Teacher.findByIdAndDelete(newTeacher._id);
        return res.status(400).json({
          success: false,
          message: abacusErr.message || 'Failed to configure Abacus access for this teacher',
        });
      }
    }

    res.status(201).json({
      success: true,
      message: hasProducts
        ? 'Teacher created with product assignments; classes are ready for students.'
        : 'Teacher created successfully',
      data: {
        id: newTeacher._id,
        email: newTeacher.email,
        fullName: newTeacher.fullName,
        phone: newTeacher.phone,
        department: newTeacher.department,
        school: newTeacher.school,
        board: newTeacher.board,
        qualifications: newTeacher.qualifications,
        subjects: newTeacher.subjects,
        productAssignments: newTeacher.productAssignments || [],
        assignedClassIds: (newTeacher.assignedClassIds || []).map(String),
        isActive: newTeacher.isActive,
      },
    });
  } catch (error) {
    console.error('Create teacher error:', error);
    console.error('Create teacher error stack:', error.stack);
    
    // Provide more specific error messages
    let errorMessage = 'Failed to create teacher';
    
    if (error.name === 'ValidationError') {
      errorMessage = `Validation error: ${Object.values(error.errors).map((e) => e.message).join(', ')}`;
    } else if (error.code === 11000) {
      const { formatDuplicateKeyError } = await import('../utils/loginIdentity.js');
      errorMessage =
        formatDuplicateKeyError(error, {
          username: 'A teacher with this username already exists',
          email: 'A teacher with this contact email already exists',
          default: 'A teacher with this login already exists',
        }) || 'A teacher with this login already exists';
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    res.status(error.status || 500).json({ 
      success: false, 
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

function parseResetPassword(body) {
  const password = String(body?.password || '').trim();
  if (!password || password.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters'), { status: 400 });
  }
  return password;
}

/** POST /api/admin/students/:id/reset-password — school admin or super-admin school scope */
export const resetStudentPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const password = parseResetPassword(req.body);

    const filter = { _id: id, role: 'student' };
    if (adminId) filter.assignedAdmin = adminId;

    const student = await User.findOne(filter);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    student.password = await bcrypt.hash(password, 12);
    student.passwordChangedAt = new Date();
    await student.save();

    const { logStudentAccountAudit } = await import('../services/studentLoginGenerator.js');
    await logStudentAccountAudit({
      action: 'ADMIN_PASSWORD_RESET',
      actorId: req.user?.userId || req.user?.id,
      actorRole: req.user?.role || 'admin',
      schoolAdminId: adminId,
      studentId: student._id,
      metadata: { username: student.username },
    });

    res.json({
      success: true,
      message: 'Student password reset successfully',
      data: { id: student._id, username: student.username },
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to reset student password',
    });
  }
};

/** POST /api/admin/teachers/:id/reset-password — school admin or super-admin school scope */
export const resetTeacherPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const password = parseResetPassword(req.body);

    const filter = { _id: id };
    if (adminId) filter.adminId = adminId;

    const teacher = await Teacher.findOne(filter);
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Teacher not found' });
    }

    teacher.password = await bcrypt.hash(password, 12);
    await teacher.save();

    res.json({
      success: true,
      message: 'Teacher password reset successfully',
      data: { id: teacher._id, username: teacher.username },
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to reset teacher password',
    });
  }
};

export const updateTeacher = async (req, res) => {
  try {
    const { id } = req.params;
    const { fullName, username, phone, department, qualifications, subjects, isActive } = req.body;
    const adminId = req.adminId;

    if (!isValidOptionalPhoneTenDigits(phone)) {
      return res.status(400).json({
        success: false,
        message: 'Phone must be exactly 10 digits, or left empty',
      });
    }

    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }

    const existingTeacher = await Teacher.findOne(filter);
    if (!existingTeacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found or access denied',
      });
    }

    const updates = {
      fullName,
      phone: normalizePhoneTenDigits(phone || ''),
      department,
      qualifications,
      subjects,
      isActive,
    };

    if (username !== undefined) {
      const nextUsername = String(username || '').trim().toLowerCase();
      if (!nextUsername) {
        return res.status(400).json({ success: false, message: 'Username is required' });
      }
      const clash = await Teacher.findOne({
        username: nextUsername,
        _id: { $ne: id },
      }).select('_id');
      if (clash) {
        return res.status(400).json({
          success: false,
          message: 'A teacher with this username already exists',
        });
      }
      updates.username = nextUsername;
    }

    const updatedTeacher = await Teacher.findOneAndUpdate(filter, updates, { new: true }).select('-password');
    
    if (!updatedTeacher) {
      return res.status(404).json({ 
        success: false, 
        message: 'Teacher not found or access denied' 
      });
    }

    const { category, level } = req.body;
    if (adminId) {
      const wantsAbacus = personWantsAbacus(req.body);
      if (req.body.abacusEnabled === false || req.body.abacusEnabled === 'false') {
        const { revokeLmsPersonAbacusAccess } = await import('../services/abacusService.js');
        await revokeLmsPersonAbacusAccess(adminId, 'teacher', updatedTeacher.username);
      } else if (wantsAbacus && category && level) {
        const { patchLmsPersonAbacusAccess } = await import('../services/abacusService.js');
        const syncPassword = String(req.body.password || req.body.abacusSyncPassword || '').trim();
        await patchLmsPersonAbacusAccess(adminId, 'teacher', {
          lmsUserId: updatedTeacher._id,
          username: updatedTeacher.username,
          fullName: updatedTeacher.fullName,
          phone: updatedTeacher.phone,
          category,
          level,
          password: syncPassword || undefined,
        });
      }
    }
    
    res.json({
      success: true,
      message: 'Teacher updated successfully',
      data: updatedTeacher
    });
  } catch (error) {
    console.error('Update teacher error:', error);
    const message = error?.message || 'Failed to update teacher';
    const isClient = /required|Abacus|username|password/i.test(message);
    res.status(isClient ? 400 : 500).json({ success: false, message });
  }
};

export const deleteTeacher = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const deletedTeacher = await Teacher.findOneAndDelete(filter);
    
    if (!deletedTeacher) {
      return res.status(404).json({ 
        success: false, 
        message: 'Teacher not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Teacher deleted successfully'
    });
  } catch (error) {
    console.error('Delete teacher error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete teacher' });
  }
};

// Video/Course Management
export const getVideos = async (req, res) => {
  try {
    const adminId = req.adminId;
    const filter = adminId ? { adminId } : {};
    
    const videos = await Video.find(filter)
      .populate('createdBy', 'fullName')
      .sort({ createdAt: -1 })
      .limit(500); // Reasonable limit
    
    res.json({
      success: true,
      data: videos
    });
  } catch (error) {
    console.error('Get videos error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch videos' });
  }
};

export const createVideo = async (req, res) => {
  try {
    const { title, description, videoUrl, thumbnailUrl, duration, subjectId, difficulty, youtubeUrl } = req.body;
    const adminId = req.adminId;
    
    const newVideo = new Video({
      title,
      description,
      videoUrl,
      thumbnailUrl,
      duration,
      subjectId,
      difficulty: difficulty || 'beginner',
      youtubeUrl,
      isYouTubeVideo: !!youtubeUrl,
      isPublished: true,
      adminId
    });
    
    await newVideo.save();
    
    res.status(201).json({
      success: true,
      message: 'Video created successfully',
      data: newVideo
    });
  } catch (error) {
    console.error('Create video error:', error);
    res.status(500).json({ success: false, message: 'Failed to create video' });
  }
};

export const updateVideo = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    const adminId = req.adminId;
    
    // Build update filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const updatedVideo = await Video.findOneAndUpdate(
      filter,
      updateData,
      { new: true }
    );
    
    if (!updatedVideo) {
      return res.status(404).json({ 
        success: false, 
        message: 'Video not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Video updated successfully',
      data: updatedVideo
    });
  } catch (error) {
    console.error('Update video error:', error);
    res.status(500).json({ success: false, message: 'Failed to update video' });
  }
};

export const deleteVideo = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const deletedVideo = await Video.findOneAndDelete(filter);
    
    if (!deletedVideo) {
      return res.status(404).json({ 
        success: false, 
        message: 'Video not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Video deleted successfully'
    });
  } catch (error) {
    console.error('Delete video error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete video' });
  }
};

// Assessment Management
export const getAssessments = async (req, res) => {
  try {
    const adminId = req.adminId;
    const filter = adminId ? { adminId } : {};
    
    const assessments = await Assessment.find(filter)
      .populate('createdBy', 'fullName')
      .sort({ createdAt: -1 })
      .limit(500); // Reasonable limit
    
    res.json({
      success: true,
      data: assessments
    });
  } catch (error) {
    console.error('Get assessments error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch assessments' });
  }
};

export const createAssessment = async (req, res) => {
  try {
    const { title, description, questions, subjectIds, difficulty, duration, driveLink } = req.body;
    const adminId = req.adminId;
    
    // Calculate total points
    const totalPoints = questions.reduce((sum, q) => sum + (q.points || 1), 0);
    
    const newAssessment = new Assessment({
      title,
      description,
      questions,
      subjectIds,
      difficulty: difficulty || 'beginner',
      duration,
      totalPoints,
      driveLink,
      isDriveQuiz: !!driveLink,
      isPublished: true,
      adminId
    });
    
    await newAssessment.save();
    
    res.status(201).json({
      success: true,
      message: 'Assessment created successfully',
      data: newAssessment
    });
  } catch (error) {
    console.error('Create assessment error:', error);
    res.status(500).json({ success: false, message: 'Failed to create assessment' });
  }
};

export const updateAssessment = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    const adminId = req.adminId;
    
    // Recalculate total points if questions are updated
    if (updateData.questions) {
      updateData.totalPoints = updateData.questions.reduce((sum, q) => sum + (q.points || 1), 0);
    }
    
    // Build update filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const updatedAssessment = await Assessment.findOneAndUpdate(
      filter,
      updateData,
      { new: true }
    );
    
    if (!updatedAssessment) {
      return res.status(404).json({ 
        success: false, 
        message: 'Assessment not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Assessment updated successfully',
      data: updatedAssessment
    });
  } catch (error) {
    console.error('Update assessment error:', error);
    res.status(500).json({ success: false, message: 'Failed to update assessment' });
  }
};

export const deleteAssessment = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const deletedAssessment = await Assessment.findOneAndDelete(filter);
    
    if (!deletedAssessment) {
      return res.status(404).json({ 
        success: false, 
        message: 'Assessment not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Assessment deleted successfully'
    });
  } catch (error) {
    console.error('Delete assessment error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete assessment' });
  }
};

// Analytics
export const getAnalytics = async (req, res) => {
  try {
    const adminId = req.adminId;
    
    // Build filters based on user role
    const videoFilter = adminId ? { adminId } : {};
    const assessmentFilter = adminId ? { adminId } : {};
    const userFilter = adminId ? { assignedAdmin: adminId } : {};
    const teacherFilter = adminId ? { adminId } : {};
    
    const [
      totalVideos,
      totalAssessments,
      totalStudents,
      totalTeachers,
      activeStudents,
      recentVideos,
      recentAssessments
    ] = await Promise.all([
      Video.countDocuments(videoFilter),
      Assessment.countDocuments(assessmentFilter),
      User.countDocuments({ role: 'student', ...userFilter }),
      Teacher.countDocuments(teacherFilter),
      User.countDocuments({ 
        role: 'student', 
        isActive: true, 
        ...userFilter 
      }),
      Video.find(videoFilter)
        .sort({ createdAt: -1 })
        .limit(5)
        .select('title createdAt views'),
      Assessment.find(assessmentFilter)
        .sort({ createdAt: -1 })
        .limit(5)
        .select('title createdAt totalPoints')
    ]);
    
    // Calculate engagement metrics
    const totalViews = await Video.aggregate([
      { $match: videoFilter },
      { $group: { _id: null, totalViews: { $sum: '$views' } } }
    ]);
    
    const avgViews = totalViews.length > 0 ? totalViews[0].totalViews / totalVideos : 0;
    
    res.json({
      success: true,
      data: {
        overview: {
          totalVideos,
          totalAssessments,
          totalStudents,
          totalTeachers,
          activeStudents,
          avgViews: Math.round(avgViews)
        },
        recentActivity: {
          videos: recentVideos,
          assessments: recentAssessments
        },
        engagement: {
          studentEngagement: totalStudents > 0 ? Math.round((activeStudents / totalStudents) * 100) : 0,
          contentEngagement: avgViews > 0 ? Math.round(Math.min(avgViews / 100, 100)) : 0
        }
      }
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch analytics' });
  }
};

// Student Analytics for Admin Dashboard - Optimized with aggregation
export const getStudentAnalytics = async (req, res) => {
  try {
    const adminId = req.adminId;
    
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Admin ID not found' });
    }

    const studentFilter = { role: 'student', assignedAdmin: adminId };
    const schoolStudents = await User.find(studentFilter).select('_id classNumber').lean();
    const schoolStudentIds = schoolStudents.map((s) => s._id).filter(Boolean);

    const classDistributionMap = schoolStudents.reduce((acc, student) => {
      const rawClass = String(student?.classNumber || '').trim();
      const className = rawClass || 'Unassigned';
      acc[className] = (acc[className] || 0) + 1;
      return acc;
    }, {});

    const classDistributionArray = Object.entries(classDistributionMap)
      .map(([className, count]) => ({ className, count }))
      .sort((a, b) => b.count - a.count);

    // Scope exam results by the admin's students. This is more reliable than
    // depending only on ExamResult.adminId, which may be missing on old rows.
    const adminObjectId = mongoose.Types.ObjectId.isValid(adminId)
      ? new mongoose.Types.ObjectId(adminId)
      : null;
    const resultScope = schoolStudentIds.length > 0
      ? {
          userId: { $in: schoolStudentIds },
          ...(adminObjectId
            ? { $or: [{ adminId: adminObjectId }, { adminId: null }, { adminId: { $exists: false } }] }
            : {}),
        }
      : { _id: null };

    // Get exam results with limit and lean for performance
    const examResults = await ExamResult.find(resultScope)
      .populate('userId', 'fullName email classNumber')
      .populate('examId', 'title subject')
      .sort({ completedAt: -1 })
      .limit(1000) // Limit to recent 1000 results
      .lean();

    // Performance Metrics using aggregation
    const performanceMetricsAgg = await ExamResult.aggregate([
      { $match: resultScope },
      { $group: {
          _id: null,
          totalExams: { $sum: 1 },
          totalMarksObtained: { $sum: '$obtainedMarks' },
          totalMarksPossible: { $sum: '$totalMarks' }
        }
      }
    ]);

    const metrics = performanceMetricsAgg[0] || { totalExams: 0, totalMarksObtained: 0, totalMarksPossible: 0 };
    const averageScore = metrics.totalMarksPossible > 0 
      ? ((metrics.totalMarksObtained / metrics.totalMarksPossible) * 100).toFixed(1) 
      : 0;

    // Top Performers using aggregation
    const topPerformersAgg = await ExamResult.aggregate([
      { $match: resultScope },
      { $group: {
          _id: '$userId',
          totalExams: { $sum: 1 },
          totalMarks: { $sum: '$obtainedMarks' },
          totalPossibleMarks: { $sum: '$totalMarks' }
        }
      },
      { $sort: { totalMarks: -1 } },
      { $limit: 10 },
      { $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'student'
        }
      },
      { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
      { $project: {
          studentName: { $ifNull: ['$student.fullName', 'Unknown'] },
          studentEmail: { $ifNull: ['$student.email', ''] },
          totalExams: 1,
          averageScore: {
            $cond: [
              { $gt: ['$totalPossibleMarks', 0] },
              { $multiply: [{ $divide: ['$totalMarks', '$totalPossibleMarks'] }, 100] },
              0
            ]
          }
        }
      }
    ]);

    const topPerformers = topPerformersAgg.map(perf => ({
        studentName: perf.studentName,
        studentEmail: perf.studentEmail,
        totalExams: perf.totalExams,
      averageScore: parseFloat(perf.averageScore.toFixed(1))
    }));

    // Subject Performance using aggregation
    const subjectPerformanceAgg = await ExamResult.aggregate([
      { $match: resultScope },
      { $lookup: {
          from: 'exams',
          localField: 'examId',
          foreignField: '_id',
          as: 'exam'
        }
      },
      { $unwind: { path: '$exam', preserveNullAndEmptyArrays: true } },
      { $group: {
          _id: { $ifNull: ['$exam.subject', 'Unknown'] },
          totalExams: { $sum: 1 },
          totalMarks: { $sum: '$obtainedMarks' },
          totalPossibleMarks: { $sum: '$totalMarks' }
        }
      },
      { $project: {
          subject: '$_id',
          totalExams: 1,
          averageScore: {
            $cond: [
              { $gt: ['$totalPossibleMarks', 0] },
              { $multiply: [{ $divide: ['$totalMarks', '$totalPossibleMarks'] }, 100] },
              0
            ]
          },
          _id: 0
        }
      },
      { $sort: { averageScore: -1 } }
    ]);

    const subjectPerformanceArray = subjectPerformanceAgg.map(subj => ({
        subject: subj.subject,
      averageScore: parseFloat(subj.averageScore.toFixed(1)),
        totalExams: subj.totalExams
    }));

    // Recent Activity (last 5 exam results) - already limited above
    const recentActivity = examResults.slice(0, 5).map(result => ({
      studentName: result.userId?.fullName || 'Unknown',
      examTitle: result.examId?.title || result.examTitle || 'Unknown',
      score: result.percentage || 0,
      completedAt: result.completedAt
    }));

    res.json({
      success: true,
      data: {
        classDistribution: classDistributionArray,
        performanceMetrics: {
          averageScore: parseFloat(averageScore),
          totalExamsTaken: metrics.totalExams,
          topPerformers
        },
        subjectPerformance: subjectPerformanceArray,
        recentActivity
      }
    });
  } catch (error) {
    console.error('Student analytics error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch student analytics' });
  }
};

// Exam Management
export const getExams = async (req, res) => {
  try {
    const adminId = req.adminId;
    const filter = adminId ? { adminId } : {};
    
    const exams = await Exam.find(filter)
      .populate('createdBy', 'fullName')
      .populate('questions')
      .sort({ createdAt: -1 })
      .limit(200); // Reasonable limit (exams can be large with questions)
    
    res.json({
      success: true,
      data: exams
    });
  } catch (error) {
    console.error('Get exams error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch exams' });
  }
};

export const createExam = async (req, res) => {
  try {
    const { title, description, examType, duration, totalQuestions, totalMarks, instructions, startDate, endDate } = req.body;
    const adminId = req.adminId;
    
    const newExam = new Exam({
      title,
      description,
      examType: examType || 'weekend',
      duration,
      totalQuestions,
      totalMarks,
      instructions,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      isActive: true,
      createdBy: req.userId,
      adminId
    });
    
    await newExam.save();
    
    res.status(201).json({
      success: true,
      message: 'Exam created successfully',
      data: newExam
    });
  } catch (error) {
    console.error('Create exam error:', error);
    res.status(500).json({ success: false, message: 'Failed to create exam' });
  }
};

export const updateExam = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;
    const adminId = req.adminId;
    
    // Convert date strings to Date objects if provided
    if (updateData.startDate) {
      updateData.startDate = new Date(updateData.startDate);
    }
    if (updateData.endDate) {
      updateData.endDate = new Date(updateData.endDate);
    }
    
    // Build update filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const updatedExam = await Exam.findOneAndUpdate(
      filter,
      updateData,
      { new: true }
    ).populate('questions');
    
    if (!updatedExam) {
      return res.status(404).json({ 
        success: false, 
        message: 'Exam not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Exam updated successfully',
      data: updatedExam
    });
  } catch (error) {
    console.error('Update exam error:', error);
    res.status(500).json({ success: false, message: 'Failed to update exam' });
  }
};

export const deleteExam = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: id };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const deletedExam = await Exam.findOneAndDelete(filter);
    
    if (!deletedExam) {
      return res.status(404).json({ 
        success: false, 
        message: 'Exam not found or access denied' 
      });
    }
    
    // Also delete associated questions
    await Question.deleteMany({ exam: id, adminId });
    
    res.json({
      success: true,
      message: 'Exam deleted successfully'
    });
  } catch (error) {
    console.error('Delete exam error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete exam' });
  }
};

// Question Management
export const getExamQuestions = async (req, res) => {
  try {
    const { examId } = req.params;
    const adminId = req.adminId;
    
    // Build filter
    const filter = { exam: examId };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const questions = await Question.find(filter).sort({ createdAt: -1 });
    
    res.json({
      success: true,
      data: questions
    });
  } catch (error) {
    console.error('Get exam questions error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch questions' });
  }
};

export const createQuestion = async (req, res) => {
  try {
    const { examId } = req.params;
    const { questionText, questionImage, questionType, options, correctAnswer, marks, negativeMarks, explanation, subject } = req.body;
    const adminId = req.adminId;
    
    const newQuestion = new Question({
      questionText,
      questionImage,
      questionType,
      options,
      correctAnswer,
      marks: marks || 1,
      negativeMarks: negativeMarks || 0,
      explanation,
      subject: subject || 'maths',
      exam: examId,
      createdBy: req.userId,
      adminId,
      isActive: true
    });
    
    await newQuestion.save();
    
    // Add question to exam and update totalQuestions count
    await Exam.updateOne(
      { _id: examId },
      buildSafeAppendQuestionPipeline(newQuestion._id)
    );
    
    res.status(201).json({
      success: true,
      message: 'Question created successfully',
      data: newQuestion
    });
  } catch (error) {
    console.error('Create question error:', error);
    res.status(500).json({ success: false, message: 'Failed to create question' });
  }
};

export const updateQuestion = async (req, res) => {
  try {
    const { questionId } = req.params;
    const updateData = req.body;
    const adminId = req.adminId;
    
    // Build update filter
    const filter = { _id: questionId };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const updatedQuestion = await Question.findOneAndUpdate(
      filter,
      updateData,
      { new: true }
    );
    
    if (!updatedQuestion) {
      return res.status(404).json({ 
        success: false, 
        message: 'Question not found or access denied' 
      });
    }
    
    res.json({
      success: true,
      message: 'Question updated successfully',
      data: updatedQuestion
    });
  } catch (error) {
    console.error('Update question error:', error);
    res.status(500).json({ success: false, message: 'Failed to update question' });
  }
};

export const deleteQuestion = async (req, res) => {
  try {
    const { questionId } = req.params;
    const adminId = req.adminId;
    
    // Build delete filter
    const filter = { _id: questionId };
    if (adminId) {
      filter.adminId = adminId;
    }
    
    const deletedQuestion = await Question.findOneAndDelete(filter);
    
    if (!deletedQuestion) {
      return res.status(404).json({ 
        success: false, 
        message: 'Question not found or access denied' 
      });
    }
    
    // Remove question from exam and decrement totalQuestions count
    await Exam.updateOne(
      { _id: deletedQuestion.exam },
      buildSafeRemoveQuestionPipeline(deletedQuestion._id)
    );
    
    res.json({
      success: true,
      message: 'Question deleted successfully'
    });
  } catch (error) {
    console.error('Delete question error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete question' });
  }
};

// Test endpoint to debug teacher data
export const testTeacherData = async (req, res) => {
  try {
    console.log('Test teacher data request received');
    console.log('req.teacherId:', req.teacherId);
    console.log('req.user:', req.user);
    
    const teacherId = req.teacherId;
    
    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'No teacherId found' });
    }
    
    // Get teacher data
    const teacher = await Teacher.findById(teacherId).populate('subjects');
    console.log('Teacher found:', teacher);
    
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Teacher not found' });
    }
    
    res.json({
      success: true,
      teacher: {
        id: teacher._id,
        email: teacher.email,
        fullName: teacher.fullName,
        assignedClassIds: teacher.assignedClassIds,
        subjects: teacher.subjects
      }
    });
  } catch (error) {
    console.error('Test teacher data error:', error);
    res.status(500).json({ success: false, message: 'Test failed', error: error.message });
  }
};

// Teacher Dashboard Stats
export const getTeacherDashboardStats = async (req, res) => {
  try {
    const teacherId = req.teacherId;

    if (!teacherId) {
      console.error('No teacherId found in request');
      return res.status(400).json({ success: false, message: 'Teacher ID not found' });
    }

    // Get teacher's assigned classes with details (only active subjects on profile)
    const teacher = await Teacher.findById(teacherId)
      .populate({
        path: 'subjects',
        match: { isActive: true },
        select: '_id name description code board classNumber isActive',
      })
      .populate({
        path: 'assignments.subjectId',
        select: '_id name description code board',
      });

    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Teacher not found' });
    }

    const explicitSubjectIdStr = new Set(
      getExplicitTeacherSubjectObjectIds(teacher).map((id) => id.toString())
    );

    // Get class details for assigned classes
    let assignedClassesDetails = [];
    let students = [];
    
    const classIdSet = new Set();
    (teacher.assignedClassIds || []).forEach((id) => classIdSet.add(String(id)));
    (teacher.assignments || []).forEach((a) => {
      if (a.classId) classIdSet.add(String(a.classId));
    });

    if (classIdSet.size > 0) {
      const classIdList = [...classIdSet];
      const classDocuments = await Class.find({
        $or: [
          { _id: { $in: classIdList.filter((id) => mongoose.Types.ObjectId.isValid(id)) } },
          { classNumber: { $in: classIdList } },
        ],
        isActive: true,
      })
        .populate('assignedSubjects', '_id name description code board')
        .select('_id classNumber section description assignedSubjects')
        .lean();

      const uniqueClassDocs = [
        ...new Map(classDocuments.map((doc) => [doc._id.toString(), doc])).values(),
      ];
      const classObjectIds = uniqueClassDocs.map((c) => c._id);

      students = await User.find({
        role: 'student',
        assignedClass: { $in: classObjectIds },
        assignedAdmin: teacher.adminId,
      })
        .populate('assignedClass', '_id classNumber section')
        .select('fullName email classNumber phone isActive createdAt lastLogin assignedClass')
        .lean();

      const studentCountByClassId = new Map();
      for (const student of students) {
        const cid = student.assignedClass?._id?.toString();
        if (cid) {
          studentCountByClassId.set(cid, (studentCountByClassId.get(cid) || 0) + 1);
        }
      }

      assignedClassesDetails = uniqueClassDocs.map((classDoc) => {
        const classIdStr = classDoc._id.toString();
        const classStudents = students.filter(
          (s) => s.assignedClass?._id?.toString() === classIdStr
        );
        const className = `${classDoc.classNumber}${classDoc.section || ''}`;

        const assignmentRows = (teacher.assignments || []).filter(
          (a) => String(a.classId) === classIdStr
        );
        const subjectFromAssignments = [
          ...new Set(
            assignmentRows
              .map((a) => a.subjectId?.name)
              .filter((name) => Boolean(name && String(name).trim()))
          ),
        ];
        const assignmentSubjectIdStr = new Set(
          assignmentRows.map((a) => String(a.subjectId?._id || a.subjectId || '')).filter(Boolean)
        );

        const assignedSubjects = (classDoc.assignedSubjects || [])
          .filter((subj) => {
            const sid = (subj._id != null ? subj._id : subj).toString();
            return explicitSubjectIdStr.has(sid) || assignmentSubjectIdStr.has(sid);
          })
          .map((subj) => ({
            _id: subj._id ? subj._id.toString() : subj.toString(),
            name: subj.name || 'Unknown Subject',
            description: subj.description || '',
            code: subj.code || '',
            board: subj.board || '',
          }));

        const subject =
          subjectFromAssignments.length > 0
            ? subjectFromAssignments.join(', ')
            : assignedSubjects.length > 0
              ? assignedSubjects.map((s) => s.name).join(', ')
              : 'General';

        return {
          id: classIdStr,
          name: className,
          classNumber: classDoc.classNumber,
          section: classDoc.section,
          description: classDoc.description || '',
          assignedSubjects,
          subject,
          schedule: 'Not scheduled',
          room: `Room ${className}`,
          studentCount: studentCountByClassId.get(classIdStr) || 0,
          students: classStudents.map((student) => ({
            id: student._id,
            name: student.fullName,
            email: student.email,
            classNumber: student.classNumber,
            phone: student.phone,
            status: student.isActive ? 'active' : 'inactive',
            createdAt: student.createdAt,
            lastLogin: student.lastLogin,
          })),
        };
      });

      if (assignedClassesDetails.length > 0) {
        const scheduleMap = await getClassScheduleAndRoomMap(
          teacherId,
          assignedClassesDetails.map((c) => c.id)
        );
        assignedClassesDetails = assignedClassesDetails.map((c) => {
          const fromTimetable = scheduleMap.get(String(c.id));
          return {
            ...c,
            schedule: fromTimetable?.schedule || c.schedule,
            room: fromTimetable?.room || c.room,
          };
        });
      }
    }

    // Get teacher's videos and assessments
    const [videos, assessments, exams] = await Promise.all([
      Video.find({ createdBy: teacherId })
        .select('title subject duration views createdAt createdBy')
        .populate('createdBy', 'fullName email')
        .lean(),
      Assessment.find({ createdBy: teacherId })
        .select('title subject questions attempts averageScore createdAt createdBy')
        .populate('createdBy', 'fullName email')
        .lean(),
      Exam.find({ createdBy: teacherId })
        .select('title subject questions duration createdAt createdBy')
        .populate('createdBy', 'fullName email')
        .lean(),
    ]);

    // Calculate average performance from student exam results
    const studentIds = students.map((s) => s._id);
    const examResults = studentIds.length
      ? await ExamResult.find({ userId: { $in: studentIds } })
          .select('percentage createdAt')
          .lean()
      : [];

    const averagePerformance =
      examResults.length > 0
        ? examResults.reduce(
            (sum, result) => sum + (Number(result.percentage) || 0),
            0,
          ) / examResults.length
        : 0;

    // Get recent activity from real data
    const recentActivity = [];
    
    // Add recent video uploads
    const recentVideos = videos
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 3)
      .map(video => ({
        action: `Video uploaded: ${video.title}`,
        time: new Date(video.createdAt).toLocaleDateString(),
        type: 'video'
      }));
    
    // Add recent assessments
    const recentAssessments = assessments
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 2)
      .map(assessment => ({
        action: `Assessment created: ${assessment.title}`,
        time: new Date(assessment.createdAt).toLocaleDateString(),
        type: 'assessment'
      }));
    
    // Add recent exam completions
    const recentExams = examResults
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 2)
      .map(result => ({
        action: `Student completed exam (Score: ${Math.round(Number(result.percentage) || 0)}%)`,
        time: new Date(result.createdAt).toLocaleDateString(),
        type: 'exam'
      }));
    
    recentActivity.push(...recentVideos, ...recentAssessments, ...recentExams);

    // Only subjects explicitly assigned on the teacher profile (not every class subject)
    const teacherSubjectsExplicit = (teacher.subjects || []).filter(
      (s) => s != null && s._id && s.isActive !== false
    );

    const teacherBoardUpper = teacher.board ? String(teacher.board).toUpperCase() : undefined;
    // Batched: resolve every subject's sibling ids in parallel, then ONE
    // grouped aggregation for all counts (was 3 queries per subject).
    const subjectSiblingIds = await Promise.all(
      teacherSubjectsExplicit.map((s) =>
        resolveSubjectContentIds(s._id, { board: teacherBoardUpper }),
      )
    );
    const allSubjectIds = [...new Set(subjectSiblingIds.flat().map(String))].map(
      (id) => new mongoose.Types.ObjectId(id)
    );
    const countRows = allSubjectIds.length
      ? await Content.aggregate([
          { $match: { subject: { $in: allSubjectIds }, isActive: true } },
          { $group: { _id: '$subject', n: { $sum: 1 } } },
        ])
      : [];
    const countBySubjectId = new Map(countRows.map((r) => [String(r._id), r.n]));
    const teacherSubjectsWithCounts = teacherSubjectsExplicit.map((s, i) => {
      const row = s.toObject ? s.toObject() : { ...s };
      const contentCount = subjectSiblingIds[i].reduce(
        (sum, id) => sum + (countBySubjectId.get(String(id)) || 0),
        0
      );
      return { ...row, contentCount };
    });

    const { formatTeacherProductScopeForApi } = await import(
      '../services/teacherProductScope.js'
    );
    const productScope = await formatTeacherProductScopeForApi(teacher._id);

    res.json({
      success: true,
      data: {
        stats: {
          totalStudents: students.length,
          totalClasses: assignedClassesDetails.length,
          totalVideos: videos.length,
          totalAssessments: assessments.length,
          totalExams: exams.length,
          averagePerformance: Math.round(averagePerformance)
        },
        teacherId: teacher._id.toString(),
        teacherEmail: teacher.email,
        productScope,
        teacherSubjects: teacherSubjectsWithCounts,
        assignedClasses: assignedClassesDetails,
        students: students.map(student => ({
          id: student._id,
          name: student.fullName,
          email: student.email,
          classNumber: student.classNumber
        })),
        videos: videos.map(video => ({
          id: video._id,
          title: video.title,
          subject: video.subject,
          duration: video.duration,
          views: video.views || 0,
          createdAt: video.createdAt,
          createdBy: video.createdBy ? {
            name: video.createdBy.fullName,
            email: video.createdBy.email
          } : null
        })),
        assessments: assessments.map(assessment => ({
          id: assessment._id,
          title: assessment.title,
          subject: assessment.subject,
          questions: assessment.questions?.length || 0,
          attempts: assessment.attempts || 0,
          averageScore: assessment.averageScore || 0,
          createdAt: assessment.createdAt,
          createdBy: assessment.createdBy ? {
            name: assessment.createdBy.fullName,
            email: assessment.createdBy.email
          } : null
        })),
        exams: exams.map(exam => ({
          id: exam._id,
          title: exam.title,
          subject: exam.subject,
          questions: exam.questions?.length || 0,
          duration: exam.duration,
          createdAt: exam.createdAt,
          createdBy: exam.createdBy ? {
            name: exam.createdBy.fullName,
            email: exam.createdBy.email
          } : null
        })),
        recentActivity
      }
    });
    
    console.log(
      'Sending teacher subjects in response (explicit profile assignments only):',
      teacherSubjectsExplicit.length
    );
  } catch (error) {
    console.error('Teacher dashboard stats error:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch teacher dashboard stats', error: error.message });
  }
};

// Assign classes to teacher
export const assignClasses = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { classIds } = req.body;
    const adminId = req.adminId;

    console.log('Assign classes request:', { teacherId, classIds, adminId });

    if (!teacherId || !classIds || !Array.isArray(classIds)) {
      return res.status(400).json({
        success: false,
        message: 'Teacher ID and class IDs array are required'
      });
    }

    // Find the teacher
    const teacher = await Teacher.findOne({ 
      _id: teacherId,
      ...(adminId ? { adminId } : {})
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    // Update teacher with new class IDs
    const updatedTeacher = await Teacher.findByIdAndUpdate(
      teacherId,
      { 
        assignedClassIds: classIds,
        updatedAt: new Date()
      },
      { new: true }
    );

    console.log('Updated teacher classes:', updatedTeacher);
    console.log('Updated teacher assignedClassIds:', updatedTeacher.assignedClassIds);

    res.json({
      success: true,
      message: 'Classes assigned successfully',
      data: updatedTeacher
    });
  } catch (error) {
    console.error('Assign classes error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to assign classes' 
    });
  }
};

// Assign subjects to teacher
export const assignSubjects = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { subjectIds } = req.body;
    const adminId = req.adminId;

    console.log('Assign subjects request:', { teacherId, subjectIds, adminId });

    if (!teacherId || !subjectIds || !Array.isArray(subjectIds)) {
      return res.status(400).json({
        success: false,
        message: 'Teacher ID and subject IDs array are required'
      });
    }

    // Find the teacher
    const teacher = await Teacher.findOne({ 
      _id: teacherId,
      ...(adminId ? { adminId } : {})
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const { assignments } = req.body;
    const updatePayload = {
      subjects: subjectIds,
      updatedAt: new Date(),
    };

    if (assignments && Array.isArray(assignments)) {
      updatePayload.assignments = assignments
        .filter((a) => a.classId && a.subjectId)
        .map((a) => ({
          classId: new mongoose.Types.ObjectId(String(a.classId)),
          subjectId: new mongoose.Types.ObjectId(String(a.subjectId)),
        }));
      const classIdsFromAssignments = [
        ...new Set(updatePayload.assignments.map((a) => String(a.classId))),
      ];
      updatePayload.assignedClassIds = [
        ...new Set([...(teacher.assignedClassIds || []).map(String), ...classIdsFromAssignments]),
      ];
    }

    const updatedTeacher = await Teacher.findByIdAndUpdate(teacherId, updatePayload, {
      new: true,
    }).populate('subjects');

    for (const subjectId of subjectIds) {
      await syncSubjectTeacher(subjectId, teacherId, adminId);
    }

    console.log('Updated teacher:', updatedTeacher);

    res.json({
      success: true,
      message: 'Subjects assigned successfully',
      data: updatedTeacher
    });
  } catch (error) {
    console.error('Assign subjects error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to assign subjects' 
    });
  }
};

// Assign book products (class/level + subjects/categories) to teacher
export const assignTeacherProductAssignments = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const adminId = req.adminId;
    const { productAssignments: rawRows } = req.body;

    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'Teacher ID is required' });
    }

    const teacher = await Teacher.findOne({
      _id: teacherId,
      ...(adminId ? { adminId } : {}),
    });
    if (!teacher) {
      return res.status(404).json({ success: false, message: 'Teacher not found' });
    }

    const {
      normalizeTeacherProductAssignments,
      validateTeacherProductAssignments,
      provisionClassesForTeacherProducts,
      syncTeacherLegacyFieldsFromProducts,
    } = await import('../services/teacherProductScope.js');

    const rows = normalizeTeacherProductAssignments(rawRows);
    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message: 'Add at least one product with class/level and subjects or categories.',
      });
    }

    await validateTeacherProductAssignments(teacher.adminId, rows);
    await provisionClassesForTeacherProducts(teacher.adminId, rows);
    await syncTeacherLegacyFieldsFromProducts(teacher, rows);
    await teacher.save();

    for (const subjectId of teacher.subjects || []) {
      await syncSubjectTeacher(subjectId, teacher._id, teacher.adminId);
    }

    const updated = await Teacher.findById(teacher._id)
      .select('-password')
      .populate({
        path: 'subjects',
        match: { isActive: true },
        select: 'name description isActive',
      })
      .lean();

    res.json({
      success: true,
      message: 'Teacher product assignments saved',
      data: {
        ...updated,
        id: updated._id,
        assignedClassIds: (updated.assignedClassIds || []).map(String),
      },
    });
  } catch (error) {
    console.error('assignTeacherProductAssignments:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to assign products to teacher',
    });
  }
};

export const getTeacherLearningPathsContent = async (req, res) => {
  try {
    const teacherId = req.teacherId;
    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'Teacher ID not found' });
    }

    const { loadTeacherAssignedLearningPathContents } = await import(
      '../utils/teacherLearningPathContent.js'
    );
    const subjectQ = req.query.subject;
    const subjectIdFilter =
      subjectQ && subjectQ !== 'all' && mongoose.Types.ObjectId.isValid(String(subjectQ))
        ? String(subjectQ)
        : null;

    const data = await loadTeacherAssignedLearningPathContents(teacherId, { subjectIdFilter });
    res.json({ success: true, data });
  } catch (error) {
    console.error('getTeacherLearningPathsContent:', error);
    res.status(500).json({ success: false, message: 'Failed to load teacher content' });
  }
};

export const getTeacherProductScope = async (req, res) => {
  try {
    const teacherId = req.teacherId;
    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'Teacher ID not found' });
    }
    const { formatTeacherProductScopeForApi } = await import(
      '../services/teacherProductScope.js'
    );
    const scope = await formatTeacherProductScopeForApi(teacherId);
    res.json({ success: true, data: scope });
  } catch (error) {
    console.error('getTeacherProductScope:', error);
    res.status(500).json({ success: false, message: 'Failed to load product scope' });
  }
};

export const getTeacherPeriods = async (req, res) => {
  try {
    const teacherId = req.teacherId;
    if (!teacherId) {
      return res.status(400).json({ success: false, message: 'Teacher ID not found' });
    }

    const { loadTeacherAssignedPeriods } = await import(
      '../utils/teacherLearningPathContent.js'
    );
    const { getProgressMapForTeacher, attachProgressToPeriods } = await import(
      '../services/productPeriodProgressService.js'
    );
    const productCode = req.query.productCode ? String(req.query.productCode) : null;
    let data = await loadTeacherAssignedPeriods(teacherId, {
      productCodeFilter: productCode,
    });
    const progressMap = await getProgressMapForTeacher(
      teacherId,
      data.map((p) => p.id),
    );
    data = attachProgressToPeriods(data, progressMap);
    res.json({ success: true, data });
  } catch (error) {
    console.error('getTeacherPeriods:', error);
    res.status(500).json({ success: false, message: 'Failed to load periods' });
  }
};

// Assign subjects to student
export const assignSubjectsToStudent = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { subjectIds } = req.body;
    const adminId = req.adminId;

    console.log('Assign subjects to student request:', { studentId, subjectIds, adminId });

    if (!studentId || !subjectIds || !Array.isArray(subjectIds)) {
      return res.status(400).json({
        success: false,
        message: 'Student ID and subject IDs array are required'
      });
    }

    // Find the student
    const student = await User.findOne({ 
      _id: studentId,
      role: 'student',
      ...(adminId ? { assignedAdmin: adminId } : {})
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found or access denied'
      });
    }

    // Verify all subjects belong to the same board as the student
    const Subject = (await import('../models/Subject.js')).default;
    const subjects = await Subject.find({ 
      _id: { $in: subjectIds },
      board: student.board
    });

    if (subjects.length !== subjectIds.length) {
      return res.status(400).json({
        success: false,
        message: 'Some subjects do not exist or belong to a different board'
      });
    }

    // Update student with assigned subjects
    const updatedStudent = await User.findByIdAndUpdate(
      studentId,
      { 
        assignedSubjects: subjectIds,
        updatedAt: new Date()
      },
      { new: true }
    ).populate('assignedSubjects', 'name description board').select('-password');

    console.log('Updated student subjects:', updatedStudent);

    res.json({
      success: true,
      message: 'Subjects assigned to student successfully',
      data: updatedStudent
    });
  } catch (error) {
    console.error('Assign subjects to student error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to assign subjects to student' 
    });
  }
};

// Get Classes
export const getClasses = async (req, res) => {
  try {
    const adminId = req.adminId;

    // Get classes from Class model with assignedSubjects populated
    const classDocuments = await Class.find({
      assignedAdmin: adminId,
      isActive: true
    })
    .populate('assignedSubjects', '_id name description code board')
    .sort({ classNumber: 1, section: 1 });

    // Get students assigned to this admin with their assignedClass populated
    const students = await User.find({ 
      role: 'student',
      assignedAdmin: adminId 
    })
    .select('fullName email classNumber phone isActive createdAt lastLogin assignedClass')
    .populate('assignedClass', '_id name classNumber section')
    .limit(2000); // Reasonable limit for students
    // Note: lean() removed to maintain populate() functionality

    // Get all teachers assigned to this admin
    const teachers = await Teacher.find({
      adminId: adminId,
      isActive: true
    }).select('fullName email assignedClassIds');
    
    console.log(`Found ${teachers.length} teachers for admin ${adminId}`);
    teachers.forEach(teacher => {
      console.log(`  Teacher: ${teacher.fullName}, assignedClassIds:`, teacher.assignedClassIds);
    });

    // Format classes with students and teachers
    // Only show students who are explicitly assigned to this class via assignedClass field
    const classes = classDocuments.map(classDoc => {
      // Get students who have this specific class assigned (by assignedClass ObjectId)
      const classStudents = students
        .filter(student => {
          // Check if student has assignedClass that matches this class
          const studentAssignedClass = student.assignedClass;
          if (!studentAssignedClass) return false;
          
          // Handle both populated and non-populated cases
          const assignedClassId = studentAssignedClass._id 
            ? studentAssignedClass._id.toString() 
            : studentAssignedClass.toString();
          
          return assignedClassId === classDoc._id.toString();
        })
        .map(student => ({
          id: student._id,
          name: student.fullName,
          email: student.email,
          classNumber: student.classNumber,
          phone: student.phone,
          status: student.isActive ? 'active' : 'inactive',
          createdAt: student.createdAt,
          lastLogin: student.lastLogin
        }));

      // Get teachers assigned to this class
      // Teachers have assignedClassIds which can contain class ObjectId (from frontend)
      const classIdStr = classDoc._id.toString();
      const classNumberStr = classDoc.classNumber;
      
      console.log(`Checking class ${classDoc.name} (ID: ${classIdStr}, Number: ${classNumberStr})`);
      
      const classTeachers = teachers
        .filter(teacher => {
          if (!teacher.assignedClassIds || teacher.assignedClassIds.length === 0) {
            return false;
          }
          
          // Check if teacher's assignedClassIds contains this class's _id
          // assignedClassIds stores ObjectIds from the frontend (classItem.id)
          const matches = teacher.assignedClassIds.some(assignedId => {
            // Normalize both IDs to strings for comparison
            const assignedIdStr = String(assignedId);
            const classIdStrNormalized = String(classIdStr);
            
            // Match by ObjectId (primary method - what frontend sends)
            if (assignedIdStr === classIdStrNormalized) {
              console.log(`  ✓ Teacher ${teacher.fullName} matched by ObjectId: ${assignedIdStr}`);
              return true;
            }
            
            // Fallback: Match by classNumber (for backward compatibility)
            if (assignedIdStr === classNumberStr) {
              console.log(`  ✓ Teacher ${teacher.fullName} matched by classNumber: ${assignedIdStr}`);
              return true;
            }
            
            return false;
          });
          
          if (!matches) {
            console.log(`  ✗ Teacher ${teacher.fullName} not matched. Their assignedClassIds:`, teacher.assignedClassIds);
          }
          
          return matches;
        })
        .map(teacher => ({
          id: teacher._id.toString(),
          name: teacher.fullName,
          email: teacher.email
        }));
      
      console.log(`  Found ${classTeachers.length} teachers for class ${classDoc.name}`);
      
      // Format assignedSubjects for frontend
      const assignedSubjects = classDoc.assignedSubjects 
        ? classDoc.assignedSubjects.map(subj => ({
            _id: subj._id ? subj._id.toString() : subj.toString(),
            id: subj._id ? subj._id.toString() : subj.toString(),
            name: subj.name || 'Unknown Subject',
            description: subj.description || '',
            code: subj.code || '',
            board: subj.board || ''
          }))
        : [];

      const displayName = `Class ${String(classDoc.classNumber || '').trim()}`;
      return {
        id: classDoc._id.toString(),
        className: displayName,
        name: displayName,
        description: classDoc.description || '',
        classNumber: classDoc.classNumber,
        section: classDoc.section,
        productCode: classDoc.productCode || '',
        assignedSubjects: assignedSubjects,
        subjects: assignedSubjects,
        subject:
          assignedSubjects.length > 0
            ? assignedSubjects.map((s) => s.name).filter(Boolean).join(', ')
            : 'General',
        grade: classDoc.classNumber,
        teacher: classTeachers.length > 0 ? classTeachers.map(t => t.name).join(', ') : 'TBD',
        teachers: classTeachers,
        schedule: 'Mon-Fri 9:00 AM',
        room: `Room ${classDoc.classNumber}${classDoc.section}`,
        studentCount: classStudents.length,
        students: classStudents,
        createdAt: classDoc.createdAt
      };
    });

    // Only return classes that were explicitly created through the Add Class form
    // No automatic class creation from student data
    
    console.log('Classes being returned:', classes.map(c => ({ 
      name: c.name, 
      classNumber: c.classNumber,
      section: c.section,
      studentCount: c.studentCount
    })));
    res.json(classes);
  } catch (error) {
    console.error('Failed to fetch classes:', error);
    res.status(500).json({ message: 'Failed to fetch classes' });
  }
};

/** Boards whose Subject rows a school admin should see (stored board + curriculum board often differ). */
function boardsForAdminSubjectScope(admin) {
  const boards = new Set();
  if (admin?.board) boards.add(normalizeSchoolBoard(admin.board));
  if (admin?.curriculumBoard) boards.add(normalizeSchoolBoard(admin.curriculumBoard));
  if (boards.size === 0) boards.add('ASLI_EXCLUSIVE_SCHOOLS');
  return [...boards];
}

// Subject Management (Admin scoped by board + class links)
export const getSubjects = async (req, res) => {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const includeCatalog = req.query.includeCatalog === 'true';
    const adminId = req.adminId || req.userId;

    if (req.user?.role === 'super-admin') {
      const query = includeInactive ? {} : { isActive: true, name: { $not: /__deleted__/ } };
      const subjects = await Subject.find(query).sort({ name: 1 }).lean();
      const formatted = await Promise.all(
        subjects.map((s) => formatAdminSubject(s, null))
      );
      const data = dedupeFormattedSubjectsByExactName(
        dedupeAdminSubjectsByPlainName(formatted),
      );
      return res.json({ success: true, data });
    }

    if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
      return res.status(400).json({ success: false, message: 'Admin context missing' });
    }

    const admin = await User.findById(adminId)
      .select('board curriculumBoard isAsliPrepExclusive')
      .lean();
    const boardList = boardsForAdminSubjectScope(admin);

    const adminClasses = await Class.find({
      assignedAdmin: adminId,
      isActive: true,
    })
      .select('_id assignedSubjects')
      .lean();
    const adminClassIds = adminClasses.map((c) => c._id);
    const subjectIdsFromClasses = new Set();
    adminClasses.forEach((c) => {
      (c.assignedSubjects || []).forEach((sid) => subjectIdsFromClasses.add(String(sid)));
    });

    const subjectQuery = { board: { $in: boardList } };
    if (!includeInactive) {
      subjectQuery.isActive = true;
      subjectQuery.name = { $not: /__deleted__/ };
    }

    let subjects = await Subject.find(subjectQuery).sort({ name: 1 }).lean();
    {
      const seen = new Set();
      subjects = subjects.filter((s) => {
        const id = String(s._id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    }

    if (!includeCatalog) {
      subjects = subjects.filter((s) => {
        if (!isCatalogStyleSubjectName(s.name)) return true;
        const sid = String(s._id);
        const linkedClassIds = (s.classIds || []).map(String);
        if (linkedClassIds.some((cid) => adminClassIds.some((aid) => String(aid) === cid))) {
          return true;
        }
        if (subjectIdsFromClasses.has(sid)) return true;
        return false;
      });
      subjects = filterCatalogSubjectsWithCleanSibling(subjects);
    }

    const formatted = await Promise.all(
      subjects.map((s) => formatAdminSubject(s, adminId, { adminListOnly: false }))
    );

    const data = includeCatalog
      ? dedupeFormattedSubjectsByExactName(formatted)
      : dedupeFormattedSubjectsByExactName(dedupeAdminSubjectsByPlainName(formatted));

    res.json({ success: true, data });
  } catch (error) {
    console.error('getSubjects error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch subjects' });
  }
};

export const createSubject = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId;
    const admin = await User.findById(adminId).select('board curriculumBoard').lean();
    const board = normalizeSchoolBoard(admin?.board || admin?.curriculumBoard || 'ASLI_EXCLUSIVE_SCHOOLS');
    const {
      name,
      description,
      teacherId,
      teacher,
      classIds,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Subject name is required' });
    }

    const normalizedName = String(name).trim();
    if (isCatalogStyleSubjectName(normalizedName)) {
      return res.status(400).json({
        success: false,
        message: 'Do not include class numbers in the subject name (e.g. use MATHS, not MATHS_6)',
      });
    }

    const existing = await Subject.findOne({
      board,
      isActive: true,
      name: normalizedName,
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Subject already exists' });
    }

    const subject = await Subject.create({
      name: normalizedName,
      description: String(description || '').trim(),
      board,
      createdBy: 'super-admin',
      isActive: true,
      classIds: [],
    });

    const resolvedTeacherId = teacherId || teacher || null;
    if (resolvedTeacherId) {
      await syncSubjectTeacher(subject._id, resolvedTeacherId, adminId);
    }

    const ids = Array.isArray(classIds) ? classIds : [];
    if (ids.length > 0) {
      await syncSubjectClassIds(subject._id, ids, adminId);
    }

    const formatted = await formatAdminSubject(
      await Subject.findById(subject._id).lean(),
      adminId
    );
    res.status(201).json({ success: true, data: formatted });
  } catch (error) {
    console.error('createSubject error:', error);
    res.status(500).json({ success: false, message: 'Failed to create subject' });
  }
};

export const updateSubject = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid subject id' });
    }
    const adminId = req.adminId || req.userId;
    const {
      name,
      description,
      teacherId,
      teacher,
      classIds,
      isActive,
    } = req.body;

    const subject = await Subject.findById(id);
    if (!subject) {
      return res.status(404).json({ success: false, message: 'Subject not found' });
    }

    if (name !== undefined) {
      const normalizedName = String(name).trim();
      if (isCatalogStyleSubjectName(normalizedName)) {
        return res.status(400).json({
          success: false,
          message: 'Do not include class numbers in the subject name',
        });
      }
      subject.name = normalizedName;
    }
    if (description !== undefined) subject.description = String(description).trim();
    if (isActive !== undefined) subject.isActive = Boolean(isActive);
    await subject.save();

    if (teacherId !== undefined || teacher !== undefined) {
      const resolvedTeacherId = teacherId ?? teacher ?? null;
      await syncSubjectTeacher(subject._id, resolvedTeacherId || null, adminId);
    }

    if (classIds !== undefined && Array.isArray(classIds)) {
      await syncSubjectClassIds(subject._id, classIds, adminId);
    }

    const formatted = await formatAdminSubject(
      await Subject.findById(id).lean(),
      adminId
    );
    res.json({ success: true, data: formatted });
  } catch (error) {
    console.error('updateSubject error:', error);
    res.status(500).json({ success: false, message: 'Failed to update subject' });
  }
};

export const deleteSubject = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid subject id' });
    }
    const subject = await Subject.findById(id);
    if (!subject) {
      return res.status(404).json({ success: false, message: 'Subject not found' });
    }
    if (!subject.isActive) {
      return res.json({ success: true, message: 'Subject already deleted' });
    }
    const { softDeleteSubject } = await import('../utils/subjectDelete.js');
    await softDeleteSubject(subject);
    res.json({ success: true, message: 'Subject deleted' });
  } catch (error) {
    console.error('deleteSubject error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete subject' });
  }
};

// Assign class to student
export const assignClassToStudent = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { classId } = req.body;
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id || req.user?.userId;

    console.log('Assign class to student request:', { studentId, classId, adminId });

    if (!studentId || !classId) {
      return res.status(400).json({
        success: false,
        message: 'Student ID and Class ID are required'
      });
    }

    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: 'Admin ID not found. Please ensure you are authenticated as an admin.'
      });
    }

    // Find the student
    const student = await User.findOne({ 
      _id: studentId,
      role: 'student',
      assignedAdmin: adminId
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found or access denied'
      });
    }

    // Find the class and verify it belongs to the admin
    const classDoc = await Class.findOne({
      _id: classId,
      assignedAdmin: adminId,
      isActive: true,
    }).populate('assignedSubjects', '_id name');

    if (!classDoc) {
      return res.status(404).json({
        success: false,
        message: 'Class not found or access denied'
      });
    }

    const classSubjectIds = (classDoc.assignedSubjects || []).map((s) =>
      s._id ? s._id : s
    );

    const admin = await User.findById(adminId).select('primaryProductCode productCodes').lean();
    const productCode =
      req.body.productCode ||
      student.licensedProductCode ||
      admin?.primaryProductCode ||
      admin?.productCodes?.[0];

    const { assertCanEnrollStudentInClass } = await import('../services/productLicenseService.js');
    await assertCanEnrollStudentInClass(adminId, classId, productCode);

    // Update student with assigned class + subjects from that class
    const updatedStudent = await User.findByIdAndUpdate(
      studentId,
      {
        assignedClass: classId,
        classNumber: classDoc.classNumber,
        assignedSubjects: classSubjectIds,
        licensedProductCode: productCode,
        primaryProductCode: productCode,
        updatedAt: new Date(),
      },
      { new: true }
    )
    .populate('assignedClass', 'name classNumber section description assignedSubjects')
    .populate('assignedSubjects', 'name description board')
    .select('-password');

    console.log('Updated student with class:', updatedStudent);

    res.json({
      success: true,
      message: 'Class assigned to student successfully',
      data: updatedStudent
    });
  } catch (error) {
    console.error('Assign class to student error:', error);
    res.status(error.status || 500).json({ 
      success: false, 
      message: error.status ? error.message : 'Failed to assign class to student',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Delete Class
export const deleteClass = async (req, res) => {
  try {
    const { id } = req.params;
    const adminId = req.adminId;
    
    if (!id) {
      return res.status(400).json({ 
        success: false, 
        message: 'Class ID is required' 
      });
    }
    
    // Find the class and verify it belongs to this admin
    const classToDelete = await Class.findOne({
      _id: id,
      assignedAdmin: adminId
    });
    
    if (!classToDelete) {
      return res.status(404).json({ 
        success: false, 
        message: 'Class not found or access denied' 
      });
    }
    
    // Delete the class from database
    await Class.findByIdAndDelete(id);
    
    console.log('Class deleted successfully:', {
      id: id,
      classNumber: classToDelete.classNumber,
      section: classToDelete.section,
      adminId: adminId
    });
    
    res.json({
      success: true,
      message: 'Class deleted successfully'
    });
  } catch (error) {
    console.error('Delete class error:', error);
    console.error('Delete class error stack:', error.stack);
    
    // Provide more specific error messages
    let errorMessage = 'Failed to delete class';
    
    if (error.name === 'CastError') {
      errorMessage = 'Invalid class ID format';
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    res.status(500).json({ 
      success: false, 
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Delete All Classes
export const deleteAllClasses = async (req, res) => {
  try {
    const adminId = req.adminId;
    
    if (!adminId) {
      return res.status(401).json({ 
        success: false, 
        message: 'Admin ID not found' 
      });
    }
    
    // Find all classes belonging to this admin
    const classesToDelete = await Class.find({
      assignedAdmin: adminId
    });
    
    if (classesToDelete.length === 0) {
      return res.json({
        success: true,
        message: 'No classes found to delete',
        deletedCount: 0
      });
    }
    
    // Delete all classes
    const deleteResult = await Class.deleteMany({
      assignedAdmin: adminId
    });
    
    console.log('All classes deleted successfully:', {
      deletedCount: deleteResult.deletedCount,
      adminId: adminId
    });
    
    res.json({
      success: true,
      message: `Successfully deleted ${deleteResult.deletedCount} class(es)`,
      deletedCount: deleteResult.deletedCount
    });
  } catch (error) {
    console.error('Delete all classes error:', error);
    console.error('Delete all classes error stack:', error.stack);
    
    res.status(500).json({ 
      success: false, 
      message: 'Failed to delete all classes',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Promote Classes
export const promoteClasses = async (req, res) => {
  try {
    const { classIds } = req.body;
    const adminId = req.adminId;
    
    if (!adminId) {
      return res.status(401).json({ 
        success: false, 
        message: 'Admin ID not found' 
      });
    }
    
    if (!classIds || !Array.isArray(classIds) || classIds.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Class IDs are required' 
      });
    }
    
    // Convert classIds to ObjectIds if they are strings
    const mongoose = (await import('mongoose')).default;
    const objectIds = classIds.map(id => {
      try {
        // If it's already an ObjectId, return it
        if (mongoose.Types.ObjectId.isValid(id)) {
          return new mongoose.Types.ObjectId(id);
        }
        return id; // Return as-is if not valid ObjectId (shouldn't happen)
      } catch (error) {
        console.error(`Invalid class ID: ${id}`, error);
        return null;
      }
    }).filter(id => id !== null);
    
    console.log('Promoting classes - Admin ID:', adminId);
    console.log('Promoting classes - Class IDs received:', classIds);
    console.log('Promoting classes - Converted ObjectIds:', objectIds);
    
    // Find all classes belonging to this admin
    const classesToPromote = await Class.find({
      _id: { $in: objectIds },
      assignedAdmin: adminId
    });
    
    console.log('Promoting classes - Found classes to promote:', classesToPromote.length);
    console.log('Promoting classes - Classes found:', classesToPromote.map(c => ({
      id: c._id.toString(),
      name: c.name,
      classNumber: c.classNumber,
      section: c.section
    })));
    
    if (classesToPromote.length === 0) {
      console.error('No classes found to promote. Possible reasons:');
      console.error('- Class IDs do not match any classes in database');
      console.error('- Classes do not belong to this admin');
      console.error('- Class IDs format is incorrect');
      return res.status(404).json({ 
        success: false, 
        message: `No classes found to promote. Found ${objectIds.length} valid IDs but ${classesToPromote.length} matching classes.` 
      });
    }
    
    const promotedClasses = [];
    const finishedClasses = [];
    
    // Import User model to update student class assignments
    const User = (await import('../models/User.js')).default;
    
    for (const classDoc of classesToPromote) {
      // Handle both positive and negative class numbers
      const cleanClassNum = classDoc.classNumber.replace(/[^-\d]/g, '');
      const currentClassNum = parseInt(cleanClassNum);
      const absClassNum = Math.abs(currentClassNum);
      
      if (isNaN(currentClassNum) || absClassNum < 1 || absClassNum > 12) {
        continue; // Skip invalid class numbers
      }
      
      if (absClassNum === 12) {
        // Mark as finished academic career
        console.log(`Marking class ${classDoc.name} (${classDoc.classNumber}${classDoc.section || ''}) as finished`);
        classDoc.isActive = false;
        classDoc.description = classDoc.description 
          ? `${classDoc.description} - Finished Academic Career`
          : 'Finished Academic Career';
        // Note: status field may not exist in Class model, so we only set isActive
        await classDoc.save();
        console.log(`Class ${classDoc.name} marked as finished`);
        
        finishedClasses.push({
          id: classDoc._id.toString(),
          name: classDoc.name,
          classNumber: classDoc.classNumber,
          section: classDoc.section
        });
        
        // Update all students in this class to mark as finished
        const studentUpdateResult = await User.updateMany(
          { assignedClass: classDoc._id },
          { 
            $set: { 
              classNumber: 'Finished',
              isActive: false
            }
          }
        );
        console.log(`Updated ${studentUpdateResult.modifiedCount} students to Finished status for class ${classDoc.name}`);
      } else {
        // Promote to next class
        // Logic: 
        // - If abs value is 11, promote to 12 (regardless of sign)
        // - If abs value < 11, promote to abs value + 1 (always positive)
        // - Negative classes like -11, -10, -9 should become 12, 11, 10, etc.
        let nextClassNum;
        if (absClassNum === 11) {
          // Class 11 or -11 → Class 12
          nextClassNum = 12;
        } else if (absClassNum < 11) {
          // Class -10, -9, ..., -1, 1, 2, ..., 10 → Next positive class
          // -10 → 11, -9 → 10, ..., -1 → 2, 1 → 2, 2 → 3, ..., 10 → 11
          nextClassNum = absClassNum + 1;
        } else {
          // Should not reach here (absClassNum > 12 is filtered out)
          nextClassNum = absClassNum + 1;
        }
        
        const nextClassNumStr = nextClassNum.toString();
        const oldClassNumber = classDoc.classNumber;
        const oldName = classDoc.name;
        
        console.log(`Promoting: ${oldClassNumber}${classDoc.section || ''} (numeric: ${currentClassNum}, abs: ${absClassNum}) → Class ${nextClassNumStr}${classDoc.section || ''}`);
        
        // Check if a class with the new number already exists
        const existingClass = await Class.findOne({
          classNumber: nextClassNumStr,
          section: classDoc.section,
          assignedAdmin: adminId
        });
        
        if (existingClass) {
          // Merge students into existing class
          await User.updateMany(
            { assignedClass: classDoc._id },
            { 
              $set: { 
                assignedClass: existingClass._id,
                classNumber: nextClassNum.toString()
              }
            }
          );
          
          // Update student count
          existingClass.studentCount = (existingClass.studentCount || 0) + (classDoc.studentCount || 0);
          await existingClass.save();
          
          // Delete the old class
          await Class.findByIdAndDelete(classDoc._id);
          
          promotedClasses.push({
            id: classDoc._id.toString(),
            oldName: oldName,
            oldClassNumber: oldClassNumber,
            newName: existingClass.name,
            newClassNumber: nextClassNumStr,
            section: classDoc.section,
            merged: true
          });
        } else {
          // Update class to new number
          classDoc.classNumber = nextClassNumStr;
          classDoc.name = `Class ${nextClassNumStr}${classDoc.section || ''}`;
          classDoc.description = classDoc.description 
            ? `${classDoc.description} - Promoted from Class ${oldClassNumber}`
            : `Promoted from Class ${oldClassNumber}`;
          await classDoc.save();
          
          // Update all students in this class
          await User.updateMany(
            { assignedClass: classDoc._id },
            { 
              $set: { 
                classNumber: nextClassNumStr
              }
            }
          );
          
          promotedClasses.push({
            id: classDoc._id,
            oldName: oldName,
            newName: classDoc.name
          });
        }
      }
    }
    
    console.log('Classes promoted successfully:', {
      promotedCount: promotedClasses.length,
      finishedCount: finishedClasses.length,
      adminId: adminId
    });
    
    res.json({
      success: true,
      message: `Successfully promoted ${promotedClasses.length} class(es)${finishedClasses.length > 0 ? ` and marked ${finishedClasses.length} as finished` : ''}`,
      promotedCount: promotedClasses.length,
      finishedCount: finishedClasses.length,
      promotedClasses,
      finishedClasses
    });
  } catch (error) {
    console.error('Promote classes error:', error);
    console.error('Promote classes error stack:', error.stack);
    
    res.status(500).json({ 
      success: false, 
      message: 'Failed to promote classes',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Create Class
export const createClass = async (req, res) => {
  try {
    const { classNumber, section, description } = req.body;
    
    // Get admin ID from request (set by extractAdminId middleware)
    // Try multiple sources: req.adminId, req.userId, req.user.id, req.user._id
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id || req.user?.userId;
    
    // Debug logging
    console.log('createClass - req.adminId:', req.adminId);
    console.log('createClass - req.userId:', req.userId);
    console.log('createClass - req.user:', req.user);
    console.log('createClass - adminId to use:', adminId);
    console.log('createClass - Request body:', { classNumber, section, description });
    
    if (!adminId) {
      console.error('createClass - No admin ID found in request');
      return res.status(401).json({ 
        success: false, 
        message: 'Admin ID not found. Please ensure you are authenticated as an admin. Try logging out and logging back in.' 
      });
    }
    
    // Validate required fields
    if (!classNumber || !section) {
      return res.status(400).json({ 
        success: false, 
        message: 'Class number and section are required' 
      });
    }

    const sectionKey = String(section).trim().toUpperCase();
    if (!/^[A-Z0-9]{1,3}$/.test(sectionKey)) {
      return res.status(400).json({ 
        success: false, 
        message: 'Section must be 1–3 letters or numbers (e.g. A, D, E1)' 
      });
    }
    
    // Get admin to inherit board and school
    // Try to find admin by ID (MongoDB ObjectId or string)
    let admin = null;
    try {
      // Try as ObjectId first
      if (mongoose.Types.ObjectId.isValid(adminId)) {
        admin = await User.findById(adminId).select(ADMIN_SCHOOL_CONTEXT_SELECT);
      } else {
        // If not valid ObjectId, try finding by email or other field
        console.log('adminId is not a valid ObjectId, trying alternative lookup');
        admin = await User.findOne({ 
          $or: [
            { _id: adminId },
            { email: req.user?.email }
          ]
        }).select(ADMIN_SCHOOL_CONTEXT_SELECT);
      }
    } catch (dbError) {
      console.error('Database error finding admin:', dbError);
      return res.status(500).json({ 
        success: false, 
        message: 'Database error while finding admin' 
      });
    }
    
    console.log('createClass - Found admin:', admin ? { 
      id: admin._id, 
      role: admin.role, 
      board: admin.board,
      schoolName: admin.schoolName,
      email: admin.email
    } : 'null');
    
    if (!admin) {
      return res.status(404).json({ 
        success: false, 
        message: `Admin not found with ID: ${adminId}. Please ensure you are logged in as an admin.` 
      });
    }
    
    if (admin.role !== 'admin') {
      return res.status(403).json({ 
        success: false, 
        message: `User with ID ${adminId} is not an admin. Role: ${admin.role}. Please log in as an admin.` 
      });
    }

    const classProductCode = await resolveAdminLicensedProductCode(admin, req.body.productCode);
    if (!classProductCode) {
      return res.status(400).json({
        success: false,
        message: NO_SCHOOL_PRODUCTS_MESSAGE,
      });
    }

    // Check if class already exists (classNumber + section + admin)
    const existingClass = await Class.findOne({
      classNumber: classNumber.trim(),
      section: sectionKey,
      assignedAdmin: adminId
    });

    if (existingClass) {
      return res.status(400).json({ 
        success: false, 
        message: `Class ${classNumber}${sectionKey} already exists. Cannot create duplicate classes.` 
      });
    }

    // Create full class name
    const fullClassName = `Class ${classNumber}`;
    
    // Create new class
    const newClass = new Class({
      classNumber: classNumber.trim(),
      section: sectionKey,
      name: fullClassName,
      description: description?.trim() || '',
      board: admin.board,
      school: admin.schoolName || '',
      assignedAdmin: adminId,
      isActive: true,
      assignedSubjects: []
    });

    await newClass.save();

    res.status(201).json({
      success: true,
      message: 'Class created successfully',
      data: {
        id: newClass._id,
        classNumber: newClass.classNumber,
        section: newClass.section,
        name: newClass.name,
        description: newClass.description,
        board: newClass.board,
        school: newClass.school,
        assignedAdmin: newClass.assignedAdmin
      }
    });
  } catch (error) {
    console.error('Failed to create class:', error);
    
    // Provide more specific error messages
    let errorMessage = 'Failed to create class';
    
    if (error.name === 'ValidationError') {
      errorMessage = `Validation error: ${Object.values(error.errors).map((e) => e.message).join(', ')}`;
    } else if (error.code === 11000) {
      // Duplicate key error (MongoDB)
      errorMessage = `Class ${req.body.classNumber}${req.body.section} already exists`;
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    res.status(500).json({ 
      success: false, 
      message: errorMessage,
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

function normalizeAssignSubjectIds(subjectIds) {
  if (!Array.isArray(subjectIds)) return { ok: false, message: 'subjectIds must be an array' };
  const validSubjectIds = [
    ...new Set(
      subjectIds
        .map((id) => String(id || '').trim())
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    ),
  ];
  if (validSubjectIds.length !== subjectIds.length) {
    return { ok: false, message: 'One or more subject IDs are invalid format' };
  }
  return { ok: true, validSubjectIds };
}

async function respondAfterClassSubjectSync(res, classDoc, validSubjectIds, adminId) {
  const syncResult = await syncClassSectionSubjects(classDoc._id, validSubjectIds, adminId);
  if (!syncResult.ok) {
    return res.status(400).json({
      success: false,
      message: syncResult.message || 'Failed to sync subjects for class',
    });
  }

  const updated = await Class.findById(classDoc._id).populate(
    'assignedSubjects',
    '_id name description code board'
  );

  console.log(
    `✅ Assigned ${validSubjectIds.length} subject(s) to class ${updated.classNumber}${updated.section || ''}`
  );

  return res.json({
    success: true,
    message: `Subjects assigned to Class ${updated.classNumber} Section ${updated.section} successfully`,
    data: {
      classId: String(updated._id),
      classNumber: updated.classNumber,
      section: updated.section,
      assignedSubjects: updated.assignedSubjects,
    },
  });
}

/** Assign subjects using the class document id (preferred — used by Class dashboard). */
export const assignSubjectsToClassById = async (req, res) => {
  try {
    const { classId } = req.params;
    const { subjectIds = [] } = req.body;
    const adminId = req.adminId;

    console.log('Assign subjects by classId:', { classId, subjectCount: subjectIds?.length, adminId });

    if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
      return res.status(401).json({ success: false, message: 'Admin ID is required' });
    }

    if (!classId || !mongoose.Types.ObjectId.isValid(String(classId))) {
      return res.status(400).json({ success: false, message: 'Valid class ID is required' });
    }

    const parsed = normalizeAssignSubjectIds(subjectIds);
    if (!parsed.ok) {
      return res.status(400).json({ success: false, message: parsed.message });
    }

    const { validSubjectIds } = parsed;

    if (validSubjectIds.length > 0) {
      const subjects = await Subject.find({ _id: { $in: validSubjectIds } }).select('_id').lean();
      if (subjects.length !== validSubjectIds.length) {
        return res.status(400).json({
          success: false,
          message: `One or more subject IDs are invalid. Found ${subjects.length} of ${validSubjectIds.length}.`,
        });
      }
    }

    const classDoc = await Class.findOne({
      _id: classId,
      assignedAdmin: adminId,
      isActive: true,
    });

    if (!classDoc) {
      return res.status(404).json({
        success: false,
        message: 'Class not found for your school. Refresh the page and try again.',
      });
    }

    return respondAfterClassSubjectSync(res, classDoc, validSubjectIds, adminId);
  } catch (error) {
    console.error('Assign subjects by classId error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to assign subjects to class',
    });
  }
};

export const assignSubjectsToClass = async (req, res) => {
  try {
    let { classNumber } = req.params;
    const { subjectIds = [], section, classId: classIdBody } = req.body;
    const adminId = req.adminId;

    console.log('Assign subjects to class request:', { classNumber, section, classIdBody, adminId });

    if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
      return res.status(401).json({ success: false, message: 'Admin ID is required' });
    }

    const parsed = normalizeAssignSubjectIds(subjectIds);
    if (!parsed.ok) {
      return res.status(400).json({ success: false, message: parsed.message });
    }
    const { validSubjectIds } = parsed;

    if (validSubjectIds.length > 0) {
      const subjects = await Subject.find({ _id: { $in: validSubjectIds } }).select('_id').lean();
      if (subjects.length !== validSubjectIds.length) {
        return res.status(400).json({
          success: false,
          message: `One or more subject IDs are invalid. Found ${subjects.length} of ${validSubjectIds.length}.`,
        });
      }
    }

    if (classIdBody && mongoose.Types.ObjectId.isValid(String(classIdBody))) {
      const classDoc = await Class.findOne({
        _id: classIdBody,
        assignedAdmin: adminId,
        isActive: true,
      });
      if (!classDoc) {
        return res.status(404).json({ success: false, message: 'Class not found' });
      }
      return respondAfterClassSubjectSync(res, classDoc, validSubjectIds, adminId);
    }

    if (!classNumber) {
      return res.status(400).json({ success: false, message: 'Class number is required' });
    }

    if (classNumber.startsWith('Class-')) {
      classNumber = classNumber.replace('Class-', '');
    }
    classNumber = decodeURIComponent(classNumber);

    if (mongoose.Types.ObjectId.isValid(classNumber) && classNumber.length === 24) {
      return res.status(400).json({
        success: false,
        message: 'Invalid class number format. Use class number (e.g. "7"), not class ID.',
      });
    }

    const classQuery = {
      classNumber,
      assignedAdmin: adminId,
      isActive: true,
    };

    if (section != null && String(section).trim() !== '') {
      classQuery.section = String(section).trim().toUpperCase();
    }

    const classesWithThisNumber = await Class.find(classQuery);

    if (classesWithThisNumber.length === 0) {
      return res.status(404).json({
        success: false,
        message: section
          ? `No class found for Class ${classNumber} Section ${section}.`
          : `No classes found with class number ${classNumber}.`,
      });
    }

    if (!section && classesWithThisNumber.length > 1) {
      return res.status(400).json({
        success: false,
        message: 'Section is required when multiple sections exist for this class number.',
      });
    }

    return respondAfterClassSubjectSync(res, classesWithThisNumber[0], validSubjectIds, adminId);
  } catch (error) {
    console.error('Assign subjects to class error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to assign subjects to class',
    });
  }
};

// AI student risk analysis removed
export const analyzeStudentRisk = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

export const downloadAndSendRiskAnalysisPDF = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

export const downloadRiskAnalysisPDF = async (_req, res) => {
  res.status(410).json({ success: false, message: 'AI student risk analysis has been removed.' });
};

/** CSV/XLSX bulk upload: creates students with class, section, and per-row password */
export const uploadStudentsCsv = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const adminId =
      req.adminId || req.userId || req.user?.userId || req.user?.id || req.user?._id;
    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: 'Admin ID not found. Please log in again as a school admin.',
      });
    }

    const result = await processStudentCsvUpload(
      req.file.buffer,
      req.file.originalname,
      adminId
    );

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('uploadStudentsCsv error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to process CSV file',
      hint: error.message?.includes('product')
        ? 'Assign book products and max students to the school in School Management (super admin)'
        : 'Required: name, username, password, classnumber, section, productcode. Optional: phone, email, rollnumber',
    });
  }
};

/** CSV/XLSX bulk upload: creates teachers + auto-creates subjects in DB */
export const uploadTeachersCsv = async (req, res) => {
  try {
    if (!assertSuperAdminCanCreateTeachers(req, res)) return;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }

    const adminId =
      req.adminId || req.userId || req.user?.userId || req.user?.id || req.user?._id;
    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: 'Admin ID not found. Please log in again as a school admin.',
      });
    }

    const result = await processTeacherCsvUpload(
      req.file.buffer,
      req.file.originalname,
      adminId
    );

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('uploadTeachersCsv error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload CSV',
      hint: error.message?.includes('Admin')
        ? 'Ensure you are logged in as a school admin'
        : 'Check CSV format: required columns name, username, password, productcode, classnumbers, subjects',
    });
  }
};

export const generateStudents = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Admin ID not found' });
    }

    const { classId, generationMode = 'count', count } = req.body || {};
    const abacusCategory = String(req.body.category || req.body.abacusCategory || '').trim();
    const abacusLevel = String(req.body.level || req.body.abacusLevel || '').trim();
    const abacusEnabled =
      req.body.abacusEnabled === true ||
      req.body.abacusEnabled === 'true' ||
      Boolean(abacusCategory && abacusLevel);

    const { generateStudentAccounts, resolveActorObjectId } = await import(
      '../services/studentLoginGenerator.js'
    );

    const rawActorId = req.user?.userId || req.user?.id || req.user?._id;
    const actorId = resolveActorObjectId(rawActorId);
    const result = await generateStudentAccounts({
      adminId,
      classId,
      generationMode,
      count,
      generatedBy: actorId,
      generatedByRole: req.user?.role || 'super-admin',
      createdBySuperAdminId: actorId,
      createdBySuperAdminUsername:
        req.user?.username || req.user?.fullName || (rawActorId ? 'Super Admin' : ''),
      abacusEnabled,
      category: abacusCategory,
      level: abacusLevel,
    });

    res.json({
      success: true,
      message: `${result.count} student account(s) generated successfully`,
      data: {
        created: result.created,
        csv: result.csv,
        count: result.count,
      },
    });
  } catch (error) {
    console.error('generateStudents error:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Failed to generate student accounts',
    });
  }
};

export const bulkDownloadStudentCredentials = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const { studentIds = [] } = req.body || {};
    const { regenerateTemporaryPasswords } = await import('../services/studentLoginGenerator.js');
    const actorId = req.user?.userId || req.user?.id || req.user?._id;

    const result = await regenerateTemporaryPasswords(studentIds, {
      adminId,
      actorId,
      actorRole: req.user?.role || 'super-admin',
    });

    if (!result.rows.length) {
      return res.status(400).json({
        success: false,
        message: 'No generated student accounts found for the selected ids',
      });
    }

    res.json({
      success: true,
      data: { created: result.rows, csv: result.csv, count: result.rows.length },
    });
  } catch (error) {
    console.error('bulkDownloadStudentCredentials error:', error);
    res.status(400).json({ success: false, message: error.message || 'Failed to download credentials' });
  }
};

export const bulkResetTemporaryPassword = async (req, res) => {
  return bulkDownloadStudentCredentials(req, res);
};

export const bulkDisableStudents = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const { studentIds = [] } = req.body || {};
    const mongoose = (await import('mongoose')).default;
    const ids = studentIds.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const result = await User.updateMany(
      {
        _id: { $in: ids },
        assignedAdmin: adminId,
        role: 'student',
        generatedAt: { $ne: null },
      },
      { $set: { isActive: false } },
    );

    res.json({ success: true, modifiedCount: result.modifiedCount });
  } catch (error) {
    console.error('bulkDisableStudents error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to disable accounts' });
  }
};

export const bulkEnableStudents = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const { studentIds = [] } = req.body || {};
    const mongoose = (await import('mongoose')).default;
    const ids = studentIds.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const result = await User.updateMany(
      {
        _id: { $in: ids },
        assignedAdmin: adminId,
        role: 'student',
        generatedAt: { $ne: null },
      },
      { $set: { isActive: true } },
    );

    res.json({ success: true, modifiedCount: result.modifiedCount });
  } catch (error) {
    console.error('bulkEnableStudents error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to enable accounts' });
  }
};

export const bulkDeleteGeneratedStudents = async (req, res) => {
  try {
    const adminId = req.adminId || req.userId || req.user?.id || req.user?._id;
    const { studentIds = [] } = req.body || {};
    const mongoose = (await import('mongoose')).default;
    const ids = studentIds.filter((id) => mongoose.Types.ObjectId.isValid(id));

    const result = await User.deleteMany({
      _id: { $in: ids },
      assignedAdmin: adminId,
      role: 'student',
      generatedAt: { $ne: null },
    });

    res.json({ success: true, deletedCount: result.deletedCount });
  } catch (error) {
    console.error('bulkDeleteGeneratedStudents error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to delete generated accounts' });
  }
};
