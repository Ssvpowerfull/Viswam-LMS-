import express from 'express';
import { getSuperAdminOttUserDetailHandler } from '../controllers/ottUsageController.js';
import { superAdminDailyLoginsHandler } from '../controllers/loginReportController.js';
import { superAdminAbacusUsageHandler } from '../controllers/abacusUsageReportController.js';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  verifyToken,
  verifySuperAdmin,
  authorizeRoles
} from '../middleware/auth.js';
import { noStoreJson } from '../middleware/noCache.js';
import {
  superAdminIsOwner,
  superAdminHasModule,
  resolveSuperAdminModuleId,
  requireSuperAdminModule,
  hydrateSuperAdminAccessFromDb,
} from '../utils/superAdminModules.js';
import { superAdminOttAnalyticsHandler, superAdminSchoolsOttUsageHandler, superAdminSchoolOttUsageDetailHandler, superAdminSchoolUsersOttUsageHandler, superAdminSchoolOttWatchLogHandler, superAdminInactiveOttUsersHandler } from './ott.js';
import productRoutes, { superAdminProductRouter } from './products.js';
import {
  superAdminModuleUsageExportHandler,
  superAdminModuleUsageSchoolsHandler,
  superAdminModuleUsageSummaryHandler,
  superAdminModuleUsageUserDetailHandler,
  superAdminModuleUsageUsersHandler,
} from '../controllers/superAdminModuleUsageController.js';
import {
  listChannelContentHandler,
  createChannelContentHandler,
  getSuperAdminOttCatalogPreviewHandler,
  getOttCloudStatusHandler,
  provisionOttContentHandler,
  updateChannelContentHandler,
  deleteChannelContentHandler,
  reorderChannelContentHandler,
  getSchoolOttRestrictionsHandler,
  updateSchoolOttRestrictionsHandler,
  getSchoolOttQuotaHandler,
  resetSchoolOttQuotaHandler,
  listSchoolsForOttHandler,
  listSchoolOttAccessVideosHandler,
} from '../controllers/curriculumHubController.js';
import {
  createPathTopicFolderHandler,
  deletePathTopicFolderHandler,
  listPathTopicFoldersHandler,
  reactivatePathTopicFolderHandler,
  reorderPathTopicFoldersHandler,
  syncPathTopicFoldersFromContentHandler,
  updatePathTopicFolderHandler,
} from '../controllers/pathTopicFolderController.js';
import { MAX_OTT_VIDEO_UPLOAD_BYTES, MAX_OTT_VIDEO_UPLOAD_GB } from '../constants/uploadLimits.js';
import {
  superAdminListProductPeriods,
  superAdminSearchProductPeriodContent,
  superAdminCreateProductPeriod,
  superAdminUpdateProductPeriod,
  superAdminDeleteProductPeriod,
  superAdminSetProductPeriodContents,
  superAdminCreateProductPeriodSubtopic,
  superAdminDeleteProductPeriodSubtopic,
  superAdminSetProductPeriodSubtopicContents,
} from '../controllers/productPeriodController.js';
import {
  createSuperAdminOperatorHandler,
  deleteSuperAdminOperatorHandler,
  listSuperAdminOperatorsHandler,
  resetSuperAdminOperatorPasswordHandler,
  updateSuperAdminOperatorHandler,
} from '../controllers/superAdminOperatorsController.js';
import {
  getAppReleaseSettings,
  putAppReleaseSettings,
} from '../controllers/appReleaseController.js';
import {
  deleteDailyDoseHandler,
  downloadDailyDoseCsvTemplateHandler,
  getDailyDoseHandler,
  listDailyDoseHandler,
  uploadDailyDoseCsvHandler,
  upsertDailyDoseHandler,
} from '../controllers/dailyDoseController.js';
import {
  createDashboardBannerHandler,
  deleteDashboardBannerHandler,
  getDashboardBannerHandler,
  listDashboardBannersHandler,
  reorderDashboardBannersHandler,
  updateDashboardBannerHandler,
  uploadDashboardBannerImageHandler,
} from '../controllers/dashboardBannerController.js';
import { getServerStorage } from '../services/serverStorage.js';
import {
  superAdminLogin,
  getDashboardStats,
  getAllAdmins,
  getAdminAnalytics,
  getAdminSchoolDetail,
  createAdmin,
  downloadSchoolsCsvTemplate,
  uploadSchoolsCsv,
  updateAdmin,
  resetAdminPassword,
  deleteAdmin,
  getAllUsers,
  createUser,
  getAllTeachers,
  createTeacher,
  getAllCourses,
  createCourse,
  getAnalytics,
  getRealTimeAnalytics,
  getSubscriptions,
  exportData,
  migrateAllBoards,
  removeDuplicates,
  importSubjectsFromContent,
  deleteRemainingSubjects,
} from '../controllers/superAdminController.js';
import {
  getAllBoards,
  getBoardDashboard,
  createSubject,
  updateSubject,
  getSubjectsByBoard,
  deleteSubject,
  uploadContent,
  getContentByBoard,
  updateContent,
  deleteContent,
  deleteAllContent,
  getBoardAnalytics,
  getBoardExportData,
  initializeBoards,
  getAllClasses
} from '../controllers/boardController.js';
import {
  createExam,
  getAllExams,
  getExamsByBoard,
  updateExam,
  deleteExam,
  addQuestion,
  bulkUploadExams,
  bulkUploadQuestions,
  convertPdfToQuestions,
  deleteQuestion,
  deleteAllQuestions,
  normalizeExamClassFields
} from '../controllers/superAdminExamController.js';
import {
  getExamPerformanceReport,
  gradeDescriptiveResult,
  listPendingExamEvaluations,
  uploadExamPaper,
} from '../controllers/examModuleController.js';
import {
  createOmrAssessment,
  listOmrAssessments,
  listOmrAssignmentSchools,
  getOmrAssessment,
  updateOmrAssessment,
  deleteOmrAssessment,
  uploadOmrQuestionPaper,
  importOmrAnswerKey,
  listOmrResults,
  listOmrTestReports,
  getOmrTestReport,
  setOmrRankRelease,
  releaseAllOmrResults,
  getOmrAnalytics,
  updateOmrSheetResult,
  deleteOmrSheetResult,
  deleteOmrSheetResults,
  getOmrStorageStats,
  purgeOmrSubmittedPhotos,
} from '../controllers/omrController.js';
import { getCalendarEvents, createCalendarEvent } from '../controllers/calendarController.js';
import { listSuperAdminOmrRosters, getSuperAdminOmrRoster, updateSuperAdminOmrRoster,
  importSuperAdminOmrRoster, deleteSuperAdminOmrRoster } from '../controllers/omrRosterAdminController.js';
import { VALID_SCHOOL_BOARDS } from '../constants/boards.js';
import { canAccessAdminData } from '../middleware/auth.js';
import superAdminSchoolRouter from './superAdminSchool.js';
import {
  approveSuperAdminOttQuotaResetRequestHandler,
  listSuperAdminOttQuotaResetRequestsHandler,
  rejectSuperAdminOttQuotaResetRequestHandler,
} from '../controllers/ottQuotaResetRequestController.js';
import aiContentStudioRouter from './aiContentStudio.js';

const router = express.Router();

// Get directory name for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configure multer for content file uploads
const contentStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/content');
    try {
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      fs.accessSync(uploadDir, fs.constants.W_OK);
    } catch (e) {
      console.error('[content upload] Cannot use uploads directory:', uploadDir, e?.code || e?.message);
      return cb(
        new Error(
          'Upload directory is missing or not writable on the server. Ensure backend/uploads/content exists and the Node process can write to it (see deployment docs).'
        )
      );
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'content-' + uniqueSuffix + ext);
  }
});

/** Multer may run fileFilter before req.body fields are parsed; always use query + infer fallback. */
function inferContentTypeFromFile(file) {
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  const documentExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.odt', '.ods', '.odp'];
  const videoExts = ['.mp4', '.mpeg', '.mpg', '.mov', '.avi', '.webm', '.mkv'];
  const audioExts = ['.mp3', '.wav', '.ogg', '.aac', '.m4a', '.flac', '.weba'];
  if (documentExts.includes(ext) || mime === 'application/pdf' || mime.includes('word') || mime.includes('sheet') || mime.includes('presentation')) {
    return 'TextBook';
  }
  if (videoExts.includes(ext) || mime.startsWith('video/')) return 'Video';
  if (audioExts.includes(ext) || mime.startsWith('audio/')) return 'Audio';
  return '';
}

// File filter based on content type
const contentFileFilter = (req, file, cb) => {
  const raw =
    req.query?.contentType ||
    req.body?.contentType ||
    inferContentTypeFromFile(file);
  const contentType = String(raw || '').trim();
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  
  // Document types (TextBook, Workbook, Material)
  const documentMimes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'application/octet-stream'
  ];
  const documentExts = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.odt', '.ods', '.odp'];
  
  // Video types
  const videoMimes = [
    'video/mp4',
    'video/x-m4v',
    'video/mpeg',
    'video/quicktime',
    'video/x-msvideo',
    'video/webm',
    'video/x-matroska'
  ];
  const videoExts = ['.mp4', '.m4v', '.mpeg', '.mpg', '.mov', '.avi', '.webm', '.mkv'];
  
  // Audio types
  const audioMimes = [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/aac',
    'audio/webm',
    'audio/x-m4a'
  ];
  const audioExts = ['.mp3', '.wav', '.ogg', '.aac', '.m4a', '.flac', '.weba'];
  
  if (contentType === 'TextBook' || contentType === 'Workbook' || contentType === 'Material' || contentType === 'Homework') {
    if (documentMimes.includes(file.mimetype) || documentExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only document files (PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX) are allowed for this content type!'), false);
    }
  } else if (contentType === 'Video') {
    if (videoMimes.includes(file.mimetype) || videoExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only video files (MP4, MPEG, MOV, AVI, WEBM, MKV) are allowed!'), false);
    }
  } else if (contentType === 'Audio') {
    if (audioMimes.includes(file.mimetype) || audioExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only audio files (MP3, WAV, OGG, AAC, M4A) are allowed!'), false);
    }
  } else {
    cb(
      new Error(
        contentType
          ? `Invalid content type "${contentType}". Use Video, Audio, TextBook, Workbook, Material, or Homework.`
          : 'Could not determine content type. Pass contentType in the URL (?contentType=TextBook) or choose a supported file type.'
      ),
      false
    );
  }
};

const contentUpload = multer({
  storage: contentStorage,
  limits: { fileSize: MAX_OTT_VIDEO_UPLOAD_BYTES },
  fileFilter: contentFileFilter,
});

// Vercel limits proxied request bodies to only a few megabytes. Web clients send
// large OTT videos in 3 MB binary chunks and the VPS assembles them here.
const OTT_CHUNK_BYTES = 3 * 1024 * 1024;
const ottChunkBody = express.raw({
  type: 'application/octet-stream',
  limit: OTT_CHUNK_BYTES + 64 * 1024,
});

function safeUploadId(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{16,80}$/.test(id) ? id : '';
}

function ottChunkDirectory(req, uploadId) {
  const owner = String(req.user?._id || req.user?.id || 'super-admin').replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(__dirname, '../uploads/.chunks', owner, uploadId);
}

// Configure multer for thumbnail image uploads
const thumbnailStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/content/thumbnails');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'thumbnail-' + uniqueSuffix + ext);
  }
});

const thumbnailUpload = multer({
  storage: thumbnailStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Video subtitle sidecars (.vtt / .srt). Kept tiny and text-only; the mobile
// player fetches and parses them itself, so any browser mimetype guess is fine.
const SUBTITLE_EXTS = new Set(['.vtt', '.srt']);
const subtitleStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/content/subtitles');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, 'subtitle-' + uniqueSuffix + ext);
  }
});

const subtitleUpload = multer({
  storage: subtitleStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB — a 3h film in WebVTT is ~300KB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (SUBTITLE_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only .vtt or .srt subtitle files are allowed'), false);
    }
  }
});

// Configure multer for spreadsheet uploads (memory storage).
// Accepts .csv, .xlsx, .xls — the controller auto-detects format from the
// file's magic bytes. Uploading .xlsx is preferred because Excel's plain CSV
// export drops non-Windows-1252 characters (θ, π, √, ≤, ≥, Δ).
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit (xlsx tends to be bigger than csv)
  },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    const allowedExt = name.endsWith('.csv') || name.endsWith('.xlsx') || name.endsWith('.xls');
    const allowedMime =
      mime.startsWith('text/') ||
      [
        'text/csv',
        'text/plain',
        'application/csv',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/octet-stream',
      ].includes(mime);

    if (allowedExt || allowedMime || !name) {
      // Mobile multipart uploads may omit originalname; accept and infer from buffer in controller.
      cb(null, true);
    } else {
      cb(new Error('Only CSV, XLSX, or XLS files are allowed'), false);
    }
  }
});

const examPaperStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/exam-papers');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.pdf';
    cb(null, `paper-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const examPaperUpload = multer({
  storage: examPaperStorage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    const name = String(file.originalname || '').toLowerCase();
    if (mime.startsWith('image/') || mime.includes('pdf') || name.endsWith('.pdf')) cb(null, true);
    else cb(new Error('Upload a PDF or image of the question paper'), false);
  },
});

const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    const isPdfExt = name.endsWith('.pdf');
    const isPdfMime = String(file.mimetype || '').toLowerCase().includes('pdf');
    if (isPdfExt || isPdfMime) cb(null, true);
    else cb(new Error('Only PDF files are allowed'), false);
  },
});

// Configure multer for exam question image uploads.
const questionImageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/questions');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `question-${uniqueSuffix}${ext || '.png'}`);
  }
});

const questionImageUpload = multer({
  storage: questionImageStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (String(file.mimetype || '').startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Configure multer for school logo uploads.
const schoolLogoStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/schools/logos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `school-logo-${uniqueSuffix}${ext || '.png'}`);
  }
});

const schoolLogoUpload = multer({
  storage: schoolLogoStorage,
  limits: { fileSize: 3 * 1024 * 1024 }, // 3MB limit
  fileFilter: (req, file, cb) => {
    if (String(file.mimetype || '').startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

const schoolPhotoStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/schools/photos');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `school-photo-${uniqueSuffix}${ext || '.png'}`);
  }
});

const schoolPhotoUpload = multer({
  storage: schoolPhotoStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (String(file.mimetype || '').startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

const productPosterStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/products/posters');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `product-poster-${uniqueSuffix}${ext || '.png'}`);
  },
});

const productPosterUpload = multer({
  storage: productPosterStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (String(file.mimetype || '').startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  },
});

const dashboardBannerImageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/dashboard-banners');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `dashboard-banner-${uniqueSuffix}${ext || '.jpg'}`);
  },
});

const dashboardBannerImageUpload = multer({
  storage: dashboardBannerImageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (String(file.mimetype || '').startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  },
});

const omrPaperStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '../uploads/omr');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    cb(null, `omr-paper-${uniqueSuffix}${ext}`);
  },
});

const omrPaperUpload = multer({
  storage: omrPaperStorage,
  limits: { fileSize: 40 * 1024 * 1024 },
});

// Public routes
router.post('/login', superAdminLogin);

// Protected routes - require super admin authentication
router.use(verifyToken);
router.use(verifySuperAdmin);

// Usage Report APIs — registered BEFORE the general module gate so analytics-only
// logins (e.g. Trail) are not mis-routed through viswam-ott-studio.
const requireAnalytics = requireSuperAdminModule('analytics');
router.get('/ott/schools/:schoolId/users/:userId/usage-detail', requireAnalytics, noStoreJson, getSuperAdminOttUserDetailHandler);
router.get('/ott/schools/usage-analytics', requireAnalytics, superAdminSchoolsOttUsageHandler);
router.get('/ott/inactive-users', requireAnalytics, superAdminInactiveOttUsersHandler);
router.get('/ott/analytics', requireAnalytics, superAdminOttAnalyticsHandler);
// OTT quota-reset requests from schools and teachers; handlers existed but were never routed.
router.get('/ott/quota-reset-requests', listSuperAdminOttQuotaResetRequestsHandler);
router.post('/ott/quota-reset-requests/:id/approve', approveSuperAdminOttQuotaResetRequestHandler);
router.post('/ott/quota-reset-requests/:id/reject', rejectSuperAdminOttQuotaResetRequestHandler);
router.get('/ott/schools/:schoolId/usage-detail', requireAnalytics, superAdminSchoolOttUsageDetailHandler);
router.get('/ott/schools/:schoolId/users-usage', requireAnalytics, superAdminSchoolUsersOttUsageHandler);
router.get('/ott/schools/:schoolId/watch-log', requireAnalytics, superAdminSchoolOttWatchLogHandler);
router.get('/analytics/logins', requireAnalytics, noStoreJson, superAdminDailyLoginsHandler);
router.get('/analytics/abacus', requireAnalytics, noStoreJson, superAdminAbacusUsageHandler);
router.get('/analytics', requireAnalytics, getAnalytics);
router.get('/analytics/realtime', requireAnalytics, getRealTimeAnalytics);

// Module Usage report — lives under the Analytics module gate like the OTT
// usage reports above, so analytics-only operators can open it.
router.get('/module-usage/summary', requireAnalytics, noStoreJson, superAdminModuleUsageSummaryHandler);
router.get('/module-usage/schools', requireAnalytics, noStoreJson, superAdminModuleUsageSchoolsHandler);
router.get('/module-usage/users', requireAnalytics, noStoreJson, superAdminModuleUsageUsersHandler);
router.get('/module-usage/export', requireAnalytics, superAdminModuleUsageExportHandler);
router.get('/module-usage/users/:userId', requireAnalytics, noStoreJson, superAdminModuleUsageUserDetailHandler);

/** Deny module APIs for team operators who were not granted that tool. */
async function gateSuperAdminModule(req, res, next) {
  try {
    const user = req.user;
    if (!user || user.role !== 'super-admin') {
      return res.status(403).json({ success: false, message: 'Access denied. Super admin required.' });
    }
    if (superAdminIsOwner(user)) return next();

    await hydrateSuperAdminAccessFromDb(user);
    if (superAdminIsOwner(user)) return next();

    const path = String(req.path || '');
    const fullPath = String(req.originalUrl || req.url || path).split('?')[0];
    const routePath = path.includes('/ott') ? path : fullPath.replace(/^\/api\/super-admin/, '') || path;
    let moduleId = null;

    if (routePath.startsWith('/operators')) moduleId = 'operators';
    else if (routePath.startsWith('/dashboard')) return next(); // shell overview
    else if (routePath.startsWith('/ai-studio')) moduleId = 'ai-content-studio';
    else if (routePath.startsWith('/products')) moduleId = 'products';
    else if (routePath.startsWith('/periods')) moduleId = 'periods';
    else if (routePath.startsWith('/calendar')) moduleId = 'calendar';
    else if (routePath.startsWith('/analytics')) moduleId = 'analytics';
    else if (routePath.startsWith('/subscriptions') || routePath.startsWith('/export')) moduleId = 'subscriptions';
    else if (routePath.startsWith('/app-release')) moduleId = 'settings';
    else if (routePath.startsWith('/daily-dose') || routePath.startsWith('/daily-doses')) moduleId = 'daily-dose';
    else if (routePath.includes('banner')) moduleId = 'home-banners';
    else if (routePath.startsWith('/admins') || routePath.startsWith('/schools')) moduleId = 'admins';
    else if (
      routePath.startsWith('/curriculum') ||
      routePath.startsWith('/path-topic') ||
      routePath.startsWith('/courses') ||
      routePath.startsWith('/subjects') ||
      routePath.startsWith('/boards') ||
      routePath.startsWith('/content') ||
      routePath.startsWith('/learning')
    ) {
      moduleId = 'subjects-and-content';
    } else if (routePath.startsWith('/exams') || routePath.includes('/exam')) moduleId = 'exams';
    else if (routePath.startsWith('/omr')) moduleId = 'omr-assessments';
    else if (routePath.startsWith('/ott') || fullPath.includes('/ott/')) {
      // Usage Report lives under /ott/* but is an analytics tool — analytics-only
      // operators must not be forced through viswam-ott-studio.
      const usageAnalyticsPath =
        routePath.includes('/usage-analytics') ||
        routePath.includes('/usage-detail') ||
        routePath.includes('/users-usage') ||
        routePath.includes('/watch-log') ||
        routePath.startsWith('/ott/inactive-users') ||
        routePath === '/ott/analytics' ||
        routePath.startsWith('/ott/analytics/') ||
        fullPath.includes('/usage-analytics') ||
        fullPath.includes('/inactive-users');
      const accessPath =
        routePath.includes('/restrictions') ||
        routePath.includes('/quota') ||
        routePath.includes('/access-videos');
      if (usageAnalyticsPath) {
        moduleId = 'analytics';
      } else if (accessPath) {
        moduleId = 'viswam-ott-access';
      } else if (
        superAdminHasModule(user, 'viswam-ott-studio') ||
        superAdminHasModule(user, 'viswam-ott-access')
      ) {
        return next();
      } else {
        moduleId = 'viswam-ott-studio';
      }
    } else if (routePath.startsWith('/users') || routePath.startsWith('/teachers')) {
      // School roster tools — treat as school management
      moduleId = 'admins';
    }

    if (!moduleId) return next();
    moduleId = resolveSuperAdminModuleId(moduleId);
    if (!superAdminHasModule(user, moduleId)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this super admin tool.',
        code: 'SUPER_ADMIN_MODULE_DENIED',
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

router.use((req, res, next) => {
  void gateSuperAdminModule(req, res, next);
});

router.get('/operators', listSuperAdminOperatorsHandler);
router.post('/operators', createSuperAdminOperatorHandler);
router.put('/operators/:id', updateSuperAdminOperatorHandler);
router.delete('/operators/:id', deleteSuperAdminOperatorHandler);
router.post('/operators/:id/reset-password', resetSuperAdminOperatorPasswordHandler);

// School calendar (before generic /:param routes)
router.get('/calendar/events', getCalendarEvents);
router.post('/calendar/events', createCalendarEvent);

// Dashboard
router.get('/dashboard/stats', getDashboardStats);
router.get('/dashboard/storage', noStoreJson, getServerStorage);
router.use('/ai-studio', aiContentStudioRouter);

router.post('/products/upload-poster', (req, res, next) => {
  productPosterUpload.single('poster')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Poster upload error',
      });
    }
    next();
  });
}, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No poster image provided',
      });
    }

    const posterUrl = `/uploads/products/posters/${req.file.filename}`;
    res.json({
      success: true,
      posterUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to upload product poster',
    });
  }
});

router.use('/products', productRoutes);
router.use('/products', superAdminProductRouter);

router.get('/periods', superAdminListProductPeriods);
router.get('/periods/content-options', superAdminSearchProductPeriodContent);
router.post('/periods', superAdminCreateProductPeriod);
router.put('/periods/:id', superAdminUpdateProductPeriod);
router.delete('/periods/:id', superAdminDeleteProductPeriod);
router.put('/periods/:id/contents', superAdminSetProductPeriodContents);
router.post('/periods/:id/subtopics', superAdminCreateProductPeriodSubtopic);
router.delete('/periods/:periodId/subtopics/:subtopicId', superAdminDeleteProductPeriodSubtopic);
router.put(
  '/periods/:periodId/subtopics/:subtopicId/contents',
  superAdminSetProductPeriodSubtopicContents,
);

router.use('/ott', noStoreJson);
router.use('/curriculum/channel-content', noStoreJson);
router.get('/curriculum/channel-content', listChannelContentHandler);
router.post('/curriculum/channel-content', createChannelContentHandler);
router.put('/curriculum/channel-content/reorder', reorderChannelContentHandler);
router.put('/curriculum/channel-content/:id', updateChannelContentHandler);
router.delete('/curriculum/channel-content/:id', deleteChannelContentHandler);
router.get('/path-topic-folders', noStoreJson, listPathTopicFoldersHandler);
router.post('/path-topic-folders', noStoreJson, createPathTopicFolderHandler);
router.post('/path-topic-folders/sync-from-content', noStoreJson, syncPathTopicFoldersFromContentHandler);
router.put('/path-topic-folders/reorder', noStoreJson, reorderPathTopicFoldersHandler);
router.post('/path-topic-folders/:id/reactivate', noStoreJson, reactivatePathTopicFolderHandler);
router.put('/path-topic-folders/:id', noStoreJson, updatePathTopicFolderHandler);
router.delete('/path-topic-folders/:id', noStoreJson, deletePathTopicFolderHandler);
router.get('/ott/schools', listSchoolsForOttHandler);
router.get('/ott/schools/:schoolId/access-videos', listSchoolOttAccessVideosHandler);
router.get('/ott/schools/:schoolId/restrictions', getSchoolOttRestrictionsHandler);
router.put('/ott/schools/:schoolId/restrictions', updateSchoolOttRestrictionsHandler);
router.get('/ott/schools/:schoolId/quota', getSchoolOttQuotaHandler);
router.post('/ott/schools/:schoolId/quota/reset', resetSchoolOttQuotaHandler);
router.get('/ott/cloud-status', getOttCloudStatusHandler);
router.get('/ott/content/:id/preview', getSuperAdminOttCatalogPreviewHandler);
router.get('/ott/progress', async (req, res) => {
  try {
    const { getProgressMap } = await import('../services/ottService.js');
    const data = await getProgressMap(req.userId);
    res.json({ success: true, data });
  } catch (err) {
    console.error('Super admin OTT progress get:', err);
    res.status(500).json({ success: false, message: 'Failed to load watch progress' });
  }
});
router.post('/ott/progress', async (req, res) => {
  try {
    const { upsertWatchProgress } = await import('../services/ottService.js');
    const result = await upsertWatchProgress(req.userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    console.error('Super admin OTT progress save:', err);
    res.status(400).json({ success: false, message: err.message || 'Failed to save progress' });
  }
});
router.get('/ott/continue-watching', async (req, res) => {
  try {
    const { getContinueWatching } = await import('../services/ottService.js');
    const ids = await getContinueWatching(req.userId);
    res.json({ success: true, data: ids });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load continue watching' });
  }
});
router.post('/ott/content/:id/provision', provisionOttContentHandler);

// Admin Management
router.get('/admins', getAllAdmins);
router.get('/admins/:adminId/analytics', getAdminAnalytics);
router.get('/admins/:adminId/school-detail', getAdminSchoolDetail);
router.use('/schools/:adminId', canAccessAdminData, superAdminSchoolRouter);
router.post('/admins/upload-logo', (req, res, next) => {
  schoolLogoUpload.single('logo')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 3MB.'
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Logo upload error'
      });
    }
    next();
  });
}, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No logo file provided'
      });
    }

    const logoUrl = `/uploads/schools/logos/${req.file.filename}`;
    res.json({
      success: true,
      logoUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to upload school logo',
      error: error.message
    });
  }
});
router.post('/admins/upload-school-photo', (req, res, next) => {
  schoolPhotoUpload.single('photo')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.'
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Photo upload error'
      });
    }
    next();
  });
}, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No photo file provided'
      });
    }

    const photoUrl = `/uploads/schools/photos/${req.file.filename}`;
    res.json({
      success: true,
      photoUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to upload school photo',
      error: error.message
    });
  }
});
router.get('/admins/csv-template', downloadSchoolsCsvTemplate);
router.post('/admins', createAdmin);
router.post('/admins/upload', (req, res, next) => {
  csvUpload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload rejected',
      });
    }
    next();
  });
}, uploadSchoolsCsv);
router.put('/admins/:id', updateAdmin);
router.post('/admins/:id/reset-password', resetAdminPassword);
router.delete('/admins/:id', deleteAdmin);
router.post('/migrate-boards', migrateAllBoards); // Migration endpoint
router.post('/remove-duplicates', removeDuplicates); // Deduplication endpoint
router.post('/import-subjects-from-content', importSubjectsFromContent); // Import subjects from content
router.post('/delete-remaining-subjects', deleteRemainingSubjects); // Delete subjects with wrong board or inactive

// User Management (Global)
router.get('/users', getAllUsers);
router.post('/users', createUser);

// Teacher Management (Global)
router.get('/teachers', getAllTeachers);
router.post('/teachers', createTeacher);

// Course Management (Global)
router.get('/courses', getAllCourses);
router.post('/courses', createCourse);

// Analytics & Reports
router.get('/subscriptions', getSubscriptions);
router.get('/export', exportData);

// App release / force-update policy (mobile APK, iOS, desktop)
router.get('/app-release', getAppReleaseSettings);
router.put('/app-release', putAppReleaseSettings);

// Home dashboard carousel banners
router.get('/dashboard-banners', noStoreJson, listDashboardBannersHandler);
router.post('/dashboard-banners', noStoreJson, createDashboardBannerHandler);
router.post('/dashboard-banners/upload-image', (req, res, next) => {
  dashboardBannerImageUpload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Banner image upload error',
      });
    }
    next();
  });
}, noStoreJson, uploadDashboardBannerImageHandler);
router.put('/dashboard-banners/reorder', noStoreJson, reorderDashboardBannersHandler);
router.get('/dashboard-banners/:id', noStoreJson, getDashboardBannerHandler);
router.put('/dashboard-banners/:id', noStoreJson, updateDashboardBannerHandler);
router.delete('/dashboard-banners/:id', noStoreJson, deleteDashboardBannerHandler);

// Daily Dose — Word a Day & Question of the Day
router.get('/daily-dose', listDailyDoseHandler);
router.get('/daily-dose/csv-template', downloadDailyDoseCsvTemplateHandler);
router.post('/daily-dose/upload-csv', csvUpload.single('file'), uploadDailyDoseCsvHandler);
router.get('/daily-dose/:id', getDailyDoseHandler);
router.post('/daily-dose', upsertDailyDoseHandler);
router.put('/daily-dose/:id', upsertDailyDoseHandler);
router.delete('/daily-dose/:id', deleteDailyDoseHandler);

// Board Management Routes
router.get('/boards', getAllBoards);
router.get('/boards/analytics/comparison', getBoardAnalytics); // Must come before parameterized routes
router.get('/boards/export', getBoardExportData); // Export detailed data
router.get('/boards/:boardCode/dashboard', getBoardDashboard);
router.get('/boards/:boardCode/analytics', getBoardAnalytics);

// Subject Management (Super Admin only)
router.post('/subjects', createSubject);
router.put('/subjects/:subjectId', updateSubject);
router.get('/subjects', async (req, res) => {
  try {
    const Subject = (await import('../models/Subject.js')).default;
    const includeInactive =
      req.query.includeInactive === 'true' && req.user?.role === 'super-admin';
    const query = {
      board: { $in: VALID_SCHOOL_BOARDS },
    };
    // Super-admin catalog view needs soft-deleted rows to match orphaned content.
    if (!includeInactive) {
      query.name = { $not: /__deleted__/ };
      query.isActive = true;
    }
    const subjects = await Subject.find(query)
      .sort({ name: 1 });
    res.json({
      success: true,
      data: subjects
    });
  } catch (error) {
    console.error('Error fetching subjects:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch subjects'
    });
  }
});
router.get('/boards/:board/subjects', getSubjectsByBoard);
router.delete('/subjects/:subjectId', deleteSubject);

// Class Management (Super Admin only)
router.get('/classes', getAllClasses);

// Content Management (Super Admin only - Vishwam Edu)
// Allow long-running OTT video uploads (up to 2 hours).
function extendUploadTimeout(req, res, next) {
  req.setTimeout(2 * 60 * 60 * 1000);
  res.setTimeout(2 * 60 * 60 * 1000);
  next();
}

// Proxy-safe chunk upload endpoint for large web videos.
router.post('/content/upload-chunk', extendUploadTimeout, ottChunkBody, async (req, res) => {
  const uploadId = safeUploadId(req.query?.uploadId);
  const chunkIndex = Number(req.query?.chunkIndex);
  const totalChunks = Number(req.query?.totalChunks);
  if (!uploadId || !Number.isInteger(chunkIndex) || chunkIndex < 0 ||
      !Number.isInteger(totalChunks) || totalChunks < 1 || chunkIndex >= totalChunks) {
    return res.status(400).json({ success: false, message: 'Invalid upload chunk metadata.' });
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0 || req.body.length > OTT_CHUNK_BYTES) {
    return res.status(400).json({ success: false, message: 'Invalid or empty upload chunk.' });
  }

  try {
    const dir = ottChunkDirectory(req, uploadId);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, `${chunkIndex}.part`), req.body);
    return res.json({ success: true, chunkIndex });
  } catch (error) {
    console.error('[content chunk upload] Failed:', error);
    return res.status(500).json({ success: false, message: 'Could not store upload chunk.' });
  }
});

router.post('/content/complete-chunk-upload', extendUploadTimeout, async (req, res) => {
  const uploadId = safeUploadId(req.body?.uploadId);
  const totalChunks = Number(req.body?.totalChunks);
  const originalName = path.basename(String(req.body?.originalName || 'video.mp4'));
  const mimeType = String(req.body?.mimeType || 'video/mp4');
  const declaredSize = Number(req.body?.fileSize);
  const inferredType = inferContentTypeFromFile({ originalname: originalName, mimetype: mimeType });
  const expectedChunks = Math.ceil(declaredSize / OTT_CHUNK_BYTES);

  if (!uploadId || !Number.isInteger(totalChunks) || totalChunks < 1 ||
      !Number.isFinite(declaredSize) || declaredSize < 1 || declaredSize > MAX_OTT_VIDEO_UPLOAD_BYTES ||
      totalChunks !== expectedChunks || inferredType !== 'Video') {
    return res.status(400).json({ success: false, message: 'Invalid video upload metadata.' });
  }

  const chunkDir = ottChunkDirectory(req, uploadId);
  const uploadDir = path.join(__dirname, '../uploads/content');
  const ext = path.extname(originalName).toLowerCase() || '.mp4';
  const filename = `content-${Date.now()}-${Math.round(Math.random() * 1E9)}${ext}`;
  const localPath = path.join(uploadDir, filename);

  try {
    await fs.promises.mkdir(uploadDir, { recursive: true });
    await fs.promises.writeFile(localPath, Buffer.alloc(0));
    let assembledSize = 0;
    for (let index = 0; index < totalChunks; index += 1) {
      const bytes = await fs.promises.readFile(path.join(chunkDir, `${index}.part`));
      assembledSize += bytes.length;
      if (assembledSize > MAX_OTT_VIDEO_UPLOAD_BYTES) throw new Error('Assembled file exceeds upload limit');
      await fs.promises.appendFile(localPath, bytes);
    }
    if (assembledSize !== declaredSize) throw new Error('Uploaded video is incomplete');

    const { uploadContentFileToConfiguredStorage } = await import('../services/cloud-storage.js');
    const { normalizeStoredUploadPath, toPublicMediaUrl } = await import('../utils/mediaUrl.js');
    const uploaded = await uploadContentFileToConfiguredStorage({
      localPath,
      originalName,
      mimeType,
      folder: 'content',
    });
    if (uploaded.shouldDeleteLocal) await fs.promises.unlink(localPath).catch(() => {});
    await fs.promises.rm(chunkDir, { recursive: true, force: true });

    const fileUrl = normalizeStoredUploadPath(uploaded.fileUrl) || uploaded.fileUrl;
    return res.json({
      success: true,
      fileUrl,
      publicUrl: toPublicMediaUrl(fileUrl),
      filename,
      originalName,
      size: assembledSize,
      mimetype: mimeType,
      storageProvider: uploaded.storageProvider,
    });
  } catch (error) {
    await fs.promises.unlink(localPath).catch(() => {});
    await fs.promises.rm(chunkDir, { recursive: true, force: true }).catch(() => {});
    console.error('[content chunk upload] Assembly failed:', error);
    return res.status(400).json({ success: false, message: error?.message || 'Could not assemble uploaded video.' });
  }
});

// File upload endpoint for content
router.post('/content/upload-file', extendUploadTimeout, (req, res, next) => {
  contentUpload.single('file')(req, res, (err) => {
    if (err) {
      console.error('Multer error:', err?.code || err?.message, err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ 
          success: false,
          message: `File too large. Maximum size is ${MAX_OTT_VIDEO_UPLOAD_GB} GB.`, 
        });
      }
      return res.status(400).json({ 
        success: false,
        message: err.message || 'File upload error',
        code: err.code || undefined,
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false,
        message: 'No file provided' 
      });
    }

    const { uploadContentFileToConfiguredStorage } = await import('../services/cloud-storage.js');
    const { normalizeStoredUploadPath, toPublicMediaUrl } = await import('../utils/mediaUrl.js');
    const localPath =
      req.file.path || path.join(req.file.destination || '', req.file.filename);
    const uploaded = await uploadContentFileToConfiguredStorage({
      localPath,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      folder: 'content',
    });
    if (uploaded.shouldDeleteLocal) {
      await fs.promises.unlink(localPath).catch(() => {});
    }
    const fileUrl = normalizeStoredUploadPath(uploaded.fileUrl) || uploaded.fileUrl;
    const publicUrl = toPublicMediaUrl(fileUrl);
    console.log('Content file uploaded successfully:', publicUrl);

    res.json({ 
      success: true,
      fileUrl,
      publicUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype,
      storageProvider: uploaded.storageProvider,
    });
  } catch (error) {
    console.error('Failed to upload content file:', {
      message: error?.message,
      stack: error?.stack,
      provider: process.env.CLOUD_STORAGE_PROVIDER || 'local',
      file: req.file
        ? { name: req.file.originalname, size: req.file.size, mime: req.file.mimetype }
        : null,
    });
    const provider = (process.env.CLOUD_STORAGE_PROVIDER || 'local').toLowerCase();
    const hint =
      provider !== 'local'
        ? ' Check cloud storage credentials (Spaces/S3) on the server.'
        : ' Check that the server uploads directory exists and is writable.';
    res.status(500).json({
      success: false,
      message: `Failed to upload file.${hint}`,
      error: error.message,
    });
  }
});

// Thumbnail image upload endpoint for content
router.post('/content/upload-thumbnail', (req, res, next) => {
  thumbnailUpload.single('thumbnail')(req, res, (err) => {
    if (err) {
      console.error('Multer error:', err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ 
          success: false,
          message: 'File too large. Maximum size is 5MB.' 
        });
      }
      return res.status(400).json({ 
        success: false,
        message: err.message || 'File upload error'
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false,
        message: 'No file provided' 
      });
    }

    const { uploadContentFileToConfiguredStorage } = await import('../services/cloud-storage.js');
    const { toPublicMediaUrl } = await import('../utils/mediaUrl.js');
    const localPath =
      req.file.path || path.join(req.file.destination || '', req.file.filename);
    const uploaded = await uploadContentFileToConfiguredStorage({
      localPath,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      folder: 'content/thumbnails',
    });
    if (uploaded.shouldDeleteLocal) {
      await fs.promises.unlink(localPath).catch(() => {});
    }
    const thumbnailUrl = toPublicMediaUrl(uploaded.fileUrl);
    console.log('Thumbnail uploaded successfully:', thumbnailUrl);

    res.json({ 
      success: true,
      thumbnailUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype,
      storageProvider: uploaded.storageProvider,
    });
  } catch (error) {
    console.error('Failed to upload thumbnail:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload thumbnail',
      error: error.message
    });
  }
});

/**
 * Upload a subtitle sidecar (.vtt / .srt) for a video. Returns `subtitleUrl`
 * which the studio then saves onto the content row via the normal
 * create/update channel-content endpoints.
 */
router.post('/content/upload-subtitle', (req, res, next) => {
  subtitleUpload.single('subtitle')(req, res, (err) => {
    if (err) {
      console.error('Subtitle multer error:', err);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Subtitle file too large. Maximum size is 2MB.',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Subtitle upload error',
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No subtitle file provided' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const mimeType = ext === '.vtt' ? 'text/vtt' : 'application/x-subrip';

    const { uploadContentFileToConfiguredStorage } = await import('../services/cloud-storage.js');
    const { toPublicMediaUrl } = await import('../utils/mediaUrl.js');
    const localPath =
      req.file.path || path.join(req.file.destination || '', req.file.filename);
    const uploaded = await uploadContentFileToConfiguredStorage({
      localPath,
      originalName: req.file.originalname,
      mimeType,
      folder: 'content/subtitles',
    });
    if (uploaded.shouldDeleteLocal) {
      await fs.promises.unlink(localPath).catch(() => {});
    }
    const subtitleUrl = toPublicMediaUrl(uploaded.fileUrl);

    res.json({
      success: true,
      subtitleUrl,
      format: ext.slice(1),
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      storageProvider: uploaded.storageProvider,
    });
  } catch (error) {
    console.error('Failed to upload subtitle:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload subtitle',
      error: error.message,
    });
  }
});

router.post('/content', uploadContent);
router.get('/content', (req, res) => {
  req.params = { ...req.params, board: 'ALL' };
  return getContentByBoard(req, res);
});
router.get('/boards/:board/content', getContentByBoard);
router.put('/content/:contentId', updateContent);
router.delete('/content/:contentId', deleteContent);
router.delete('/content', deleteAllContent); // Bulk delete all content

// Question image upload endpoint for super-admin exam management.
router.post('/upload-question-image', (req, res, next) => {
  questionImageUpload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.'
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload error'
      });
    }
    next();
  });
}, (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No image file provided'
      });
    }

    const imageUrl = `${req.protocol}://${req.get('host')}/uploads/questions/${req.file.filename}`;
    res.json({
      success: true,
      imageUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to upload image',
      error: error.message
    });
  }
});

// IQ/Rank Boost Activities Routes
router.post('/iq-rank-activities/generate-questions', async (_req, res) => {
  return res.status(410).json({
    success: false,
    message: 'AI question generation has been removed. Add questions manually instead.',
  });
});

// Get IQ/Rank questions for a class
router.get('/iq-rank-activities/questions', async (req, res) => {
  try {
    const { classNumber, subject, difficulty } = req.query;
    const IQRankQuestion = (await import('../models/IQRankQuestion.js')).default;

    const query = { isActive: true };
    if (classNumber) query.classNumber = classNumber;
    if (subject) query.subject = subject;
    if (difficulty) query.difficulty = difficulty;

    const questions = await IQRankQuestion.find(query)
      .populate('subject', 'name')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: questions
    });
  } catch (error) {
    console.error('Error fetching questions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch questions'
    });
  }
});

/** Map IQRankQuiz documents to the shape expected by super-admin IQ/Rank Boost Activities UI */
function mapQuizToActivity(quiz) {
  const q = quiz.toObject ? quiz.toObject() : { ...quiz };
  const totalQ = q.totalQuestions != null ? q.totalQuestions : (Array.isArray(q.questions) ? q.questions.length : 0);
  return {
    _id: q._id,
    title: q.title,
    description: q.description || '',
    type: q.activityType || 'quiz',
    difficulty: q.difficulty,
    points: q.points != null ? q.points : totalQ * 10,
    duration: q.durationMinutes != null ? q.durationMinutes : 30,
    subject: q.subject,
    board: q.board,
    classNumber: q.classNumber,
    questions: totalQ,
    isActive: q.isActive !== false,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
    participants: undefined,
    averageScore: undefined,
    completionRate: undefined
  };
}

// IQ/Rank Boost Activities CRUD (backed by IQRankQuiz — same resource as AI-generated quizzes)
router.get('/iq-rank-activities', async (req, res) => {
  try {
    const IQRankQuiz = (await import('../models/IQRankQuiz.js')).default;
    const list = await IQRankQuiz.find({})
      .populate('subject', 'name')
      .sort({ createdAt: -1 });
    const data = list.map(mapQuizToActivity);
    res.json({ success: true, data });
  } catch (error) {
    console.error('Error listing IQ/Rank activities:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to list activities'
    });
  }
});

router.post('/iq-rank-activities', async (req, res) => {
  try {
    const mongoose = (await import('mongoose')).default;
    const IQRankQuiz = (await import('../models/IQRankQuiz.js')).default;
    const {
      title,
      description,
      type: activityType,
      difficulty,
      points,
      duration,
      subject,
      classNumber,
      questions: questionCount,
      isActive
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Title is required' });
    }
    if (!subject || !mongoose.Types.ObjectId.isValid(subject)) {
      return res.status(400).json({ success: false, message: 'Valid subject is required' });
    }
    if (classNumber === undefined || classNumber === null || String(classNumber).trim() === '') {
      return res.status(400).json({ success: false, message: 'Class number is required' });
    }
    if (!difficulty || !['easy', 'medium', 'hard', 'expert'].includes(difficulty)) {
      return res.status(400).json({ success: false, message: 'Valid difficulty is required' });
    }

    const quiz = new IQRankQuiz({
      title: String(title).trim(),
      description: description != null ? String(description).trim() : '',
      subject,
      classNumber: String(classNumber).trim(),
      board: 'ASLI_EXCLUSIVE_SCHOOLS',
      difficulty,
      questions: [],
      totalQuestions: Math.max(0, parseInt(String(questionCount), 10) || 0),
      isActive: isActive !== false,
      activityType: activityType && ['iq-test', 'rank-boost', 'challenge', 'quiz'].includes(activityType)
        ? activityType
        : 'quiz',
      points: points != null ? Number(points) : 100,
      durationMinutes: duration != null ? Number(duration) : 30,
      generatedBy: 'super-admin'
    });
    await quiz.save();
    await quiz.populate('subject', 'name');
    res.status(201).json({ success: true, data: mapQuizToActivity(quiz) });
  } catch (error) {
    console.error('Error creating IQ/Rank activity:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create activity'
    });
  }
});

router.put('/iq-rank-activities/:id', async (req, res) => {
  try {
    const mongoose = (await import('mongoose')).default;
    const IQRankQuiz = (await import('../models/IQRankQuiz.js')).default;
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid activity id' });
    }

    const {
      title,
      description,
      type: activityType,
      difficulty,
      points,
      duration,
      subject,
      classNumber,
      questions: questionCount,
      isActive
    } = req.body;

    const update = {};
    if (title != null) update.title = String(title).trim();
    if (description != null) update.description = String(description).trim();
    if (activityType && ['iq-test', 'rank-boost', 'challenge', 'quiz'].includes(activityType)) {
      update.activityType = activityType;
    }
    if (difficulty && ['easy', 'medium', 'hard', 'expert'].includes(difficulty)) {
      update.difficulty = difficulty;
    }
    if (points != null) update.points = Number(points);
    if (duration != null) update.durationMinutes = Number(duration);
    if (subject && mongoose.Types.ObjectId.isValid(subject)) update.subject = subject;
    if (classNumber != null) update.classNumber = String(classNumber).trim();
    if (questionCount != null) update.totalQuestions = Math.max(0, parseInt(String(questionCount), 10) || 0);
    if (isActive != null) update.isActive = Boolean(isActive);

    const quiz = await IQRankQuiz.findByIdAndUpdate(id, { $set: update }, { new: true })
      .populate('subject', 'name');
    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Activity not found' });
    }
    res.json({ success: true, data: mapQuizToActivity(quiz) });
  } catch (error) {
    console.error('Error updating IQ/Rank activity:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update activity'
    });
  }
});

router.delete('/iq-rank-activities/:id', async (req, res) => {
  try {
    const mongoose = (await import('mongoose')).default;
    const IQRankQuiz = (await import('../models/IQRankQuiz.js')).default;
    const IQRankQuestion = (await import('../models/IQRankQuestion.js')).default;
    const IQRankQuizResult = (await import('../models/IQRankQuizResult.js')).default;
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid activity id' });
    }

    const quiz = await IQRankQuiz.findById(id);
    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Activity not found' });
    }

    if (quiz.questions && quiz.questions.length > 0) {
      await IQRankQuestion.deleteMany({ _id: { $in: quiz.questions } });
    }
    await IQRankQuizResult.deleteMany({ quizId: quiz._id });
    await IQRankQuiz.findByIdAndDelete(id);

    res.json({ success: true, message: 'Activity deleted' });
  } catch (error) {
    console.error('Error deleting IQ/Rank activity:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to delete activity'
    });
  }
});

// Exam Management (Super Admin only)
// Note: Order matters - specific routes before parameterized ones
router.post('/exams/bulk-upload', csvUpload.single('file'), bulkUploadExams);
router.get('/exams/reports', getExamPerformanceReport);
router.get('/exams/pending-evaluation', listPendingExamEvaluations);
router.post('/exams/results/:resultId/grade', gradeDescriptiveResult);
router.post('/exams', createExam);
router.get('/exams', getAllExams);
router.post('/exams/:examId/paper', examPaperUpload.single('file'), uploadExamPaper);
router.get('/boards/:boardCode/exams', getExamsByBoard);
router.get('/exams/:examId', async (req, res) => {
  try {
    console.log('📋 Fetching exam by ID:', req.params.examId);
    const Exam = (await import('../models/Exam.js')).default;
    const exam = await Exam.findById(req.params.examId).populate('questions');
    if (!exam) {
      console.log('❌ Exam not found:', req.params.examId);
      return res.status(404).json({ success: false, message: 'Exam not found' });
    }
    console.log('✅ Exam found:', exam.title, 'Questions:', exam.questions?.length || 0);
    res.json({ success: true, data: normalizeExamClassFields(exam) });
  } catch (error) {
    console.error('❌ Get exam error:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch exam', error: error.message });
  }
});
router.put('/exams/:examId', updateExam);
router.delete('/exams/:examId', deleteExam);
router.get('/exams/:examId/questions', async (req, res) => {
  try {
    console.log('📋 Fetching questions for exam:', req.params.examId);
    const Question = (await import('../models/Question.js')).default;
    const questions = await Question.find({ exam: req.params.examId }).sort({ createdAt: 1, _id: 1 });
    console.log(`✅ Found ${questions.length} questions`);
    res.json({ success: true, data: questions });
  } catch (error) {
    console.error('❌ Get questions error:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ success: false, message: 'Failed to fetch questions', error: error.message });
  }
});
router.post('/exams/:examId/questions', addQuestion);
router.post('/exams/:examId/questions/bulk-upload', csvUpload.single('file'), bulkUploadQuestions);
router.post('/exams/:examId/questions/pdf-convert', pdfUpload.single('file'), convertPdfToQuestions);
router.delete('/exams/:examId/questions/:questionId', deleteQuestion);
router.delete('/exams/:examId/questions', deleteAllQuestions);

// Debug: Log when routes are registered
console.log('✅ Super Admin exam routes registered:', {
  'POST /exams/bulk-upload': 'bulkUploadExams',
  'POST /exams': 'createExam',
  'GET /exams': 'getAllExams',
  'GET /boards/:boardCode/exams': 'getExamsByBoard',
  'PUT /exams/:examId': 'updateExam',
  'DELETE /exams/:examId': 'deleteExam',
  'POST /exams/:examId/questions': 'addQuestion',
  'POST /exams/:examId/questions/bulk-upload': 'bulkUploadQuestions',
  'POST /exams/:examId/questions/pdf-convert': 'convertPdfToQuestions',
  'DELETE /exams/:examId/questions/:questionId': 'deleteQuestion',
  'DELETE /exams/:examId/questions': 'deleteAllQuestions'
});

router.post('/omr/assessments', createOmrAssessment);
const omrRosterUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(/\.(xlsx|xls|csv)$/i.test(file.originalname) ? null : new Error('Choose an Excel or CSV file'), /\.(xlsx|xls|csv)$/i.test(file.originalname)),
}).single('file');
router.get('/omr/rosters', noStoreJson, listSuperAdminOmrRosters);
router.get('/omr/rosters/:schoolAdminId', noStoreJson, getSuperAdminOmrRoster);
router.put('/omr/rosters/:schoolAdminId', updateSuperAdminOmrRoster);
router.delete('/omr/rosters/:schoolAdminId', deleteSuperAdminOmrRoster);
router.post('/omr/rosters/:schoolAdminId/import', (req, res, next) => omrRosterUpload(req, res, error => {
  if (error) return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'File must be smaller than 5 MB' : error.message });
  next();
}), importSuperAdminOmrRoster);
router.get('/omr/assessments', listOmrAssessments);
router.get('/omr/assignment-schools', listOmrAssignmentSchools);
router.get('/omr/assessments/:id', getOmrAssessment);
router.put('/omr/assessments/:id', updateOmrAssessment);
router.delete('/omr/assessments/:id', deleteOmrAssessment);
router.post(
  '/omr/assessments/:id/question-paper',
  omrPaperUpload.single('file'),
  uploadOmrQuestionPaper,
);
router.post(
  '/omr/assessments/:id/answer-key',
  csvUpload.single('file'),
  importOmrAnswerKey,
);
router.get('/omr/assessments/:id/results', listOmrResults);
router.get('/omr/test-reports', listOmrTestReports);
router.get('/omr/test-report', getOmrTestReport);
router.post('/omr/test-reports/rank-release', setOmrRankRelease);
router.post('/omr/test-reports/release-all', releaseAllOmrResults);
router.get('/omr/assessments/:id/analytics', getOmrAnalytics);
router.put('/omr/sheets/:sheetId', updateOmrSheetResult);
router.post('/omr/sheets/bulk-delete', deleteOmrSheetResults);
router.delete('/omr/sheets/:sheetId', deleteOmrSheetResult);
router.get('/omr/storage', getOmrStorageStats);
router.post('/omr/storage/purge-submitted-photos', purgeOmrSubmittedPhotos);

export default router;
