import { authorizeOttCast } from '../services/ottCastAuthorizeService.js';

function sendCastError(res, err) {
  const status = err.status || 400;
  res.status(status).json({
    success: false,
    message: err.message,
    code: err.code,
    error: err.code,
  });
}

export async function authorizeStudentOttCastHandler(req, res) {
  try {
    const data = await authorizeOttCast({
      role: 'student',
      userId: req.userId,
      contentId: req.body?.contentId,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendCastError(res, err);
  }
}

export async function authorizeTeacherOttCastHandler(req, res) {
  try {
    const data = await authorizeOttCast({
      role: 'teacher',
      userId: req.teacherId,
      contentId: req.body?.contentId,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendCastError(res, err);
  }
}

export async function authorizeAdminOttCastHandler(req, res) {
  try {
    const data = await authorizeOttCast({
      role: 'admin',
      userId: req.adminId || req.userId,
      contentId: req.body?.contentId,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendCastError(res, err);
  }
}
