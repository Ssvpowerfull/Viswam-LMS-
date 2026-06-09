import {
  requestStudentStream,
  requestTeacherStream,
  requestAdminStream,
  confirmStreamStarted,
} from '../services/ottStreamService.js';

export async function requestStudentOttStreamHandler(req, res) {
  try {
    const { contentId } = req.body;
    const data = await requestStudentStream(req.userId, contentId);
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}

export async function confirmStudentOttStreamStartHandler(req, res) {
  try {
    const { contentId } = req.body;
    const data = await confirmStreamStarted(req.userId, contentId, { role: 'student' });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}

export async function requestTeacherOttStreamHandler(req, res) {
  try {
    const { contentId } = req.body;
    const data = await requestTeacherStream(req.teacherId, contentId);
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}

export async function confirmTeacherOttStreamStartHandler(req, res) {
  try {
    const { contentId } = req.body;
    const data = await confirmStreamStarted(req.teacherId, contentId, { role: 'teacher' });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}

export async function requestAdminOttStreamHandler(req, res) {
  try {
    const adminId = req.adminId || req.userId;
    const { contentId } = req.body;
    const data = await requestAdminStream(adminId, contentId);
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}

export async function confirmAdminOttStreamStartHandler(req, res) {
  try {
    const adminId = req.adminId || req.userId;
    const { contentId } = req.body;
    const data = await confirmStreamStarted(adminId, contentId, { role: 'admin' });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({
      success: false,
      message: err.message,
      code: err.code,
      error: err.code,
      data: err.data,
    });
  }
}
