import { getUserOttUsageReport, getSchoolUsersOttUsage, getSchoolUsersOttWatchLog } from '../services/ottUsageService.js';
import { getSchoolOttUserDetail } from '../services/ottUserDetailService.js';

export async function getSuperAdminOttUserDetailHandler(req, res) {
  try {
    const data = await getSchoolOttUserDetail(req.params.schoolId, req.params.userId);
    res.json({ success: true, data });
  } catch (error) {
    res.status(error.status || 500).json({ success: false, message: error.message || 'Failed to load login details' });
  }
}

export async function getStudentOttUsageHandler(req, res) {
  try {
    const data = await getUserOttUsageReport(req.userId, 'student');
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to load OTT usage',
    });
  }
}

export async function getTeacherOttUsageHandler(req, res) {
  try {
    const data = await getUserOttUsageReport(req.teacherId, 'teacher');
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to load OTT usage',
    });
  }
}

export async function getAdminOttUsageHandler(req, res) {
  try {
    const data = await getUserOttUsageReport(req.adminId, 'admin');
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to load OTT usage',
    });
  }
}

export async function getAdminSchoolUsersOttUsageHandler(req, res) {
  try {
    const data = await getSchoolUsersOttUsage(req.adminId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to load school OTT usage',
    });
  }
}

export async function getSuperAdminSchoolOttWatchLogHandler(req, res) {
  try {
    const data = await getSchoolUsersOttWatchLog(req.params.schoolId, {
      monthKey: req.query.monthKey,
    });
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    console.error('Super admin school OTT watch log:', err);
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to load school OTT watch log',
    });
  }
}
