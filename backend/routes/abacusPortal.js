import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import {
  requireAbacusPortalUser,
  requireAbacusTeacher,
  requireAbacusStudent,
} from '../middleware/abacusRoles.js';
import {
  portalMeHandler,
  portalCatalogHandler,
  listPracticeResultsHandler,
  savePracticeResultHandler,
  changePasswordHandler,
} from '../controllers/portalController.js';
import {
  teacherDashboardHandler,
  studentDashboardHandler,
} from '../controllers/dashboardController.js';
import {
  generateQuestionsHandler,
  getQuestionSetHandler,
  listQuestionSetsHandler,
} from '../controllers/questionController.js';

const router = express.Router();

/** Per-route auth only — global router.use would block /api/auth/login on the shared /api mount. */
const portalUser = [verifyToken, requireAbacusPortalUser];

router.get('/portal/me', ...portalUser, portalMeHandler);
router.get('/portal/catalog', ...portalUser, portalCatalogHandler);
router.get('/portal/results', ...portalUser, listPracticeResultsHandler);
router.post('/portal/results', ...portalUser, savePracticeResultHandler);
router.post('/portal/change-password', ...portalUser, changePasswordHandler);
router.post('/portal/questions/generate', ...portalUser, generateQuestionsHandler);
router.get('/portal/questions', ...portalUser, listQuestionSetsHandler);
router.get('/portal/questions/:id', ...portalUser, getQuestionSetHandler);
router.get('/portal/teacher/dashboard', ...portalUser, requireAbacusTeacher, teacherDashboardHandler);
router.get('/portal/student/dashboard', ...portalUser, requireAbacusStudent, studentDashboardHandler);

export default router;
