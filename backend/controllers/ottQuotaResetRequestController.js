import User from '../models/User.js';
import {
  approveOttQuotaResetRequest,
  createOttQuotaResetRequest,
  getPendingOttQuotaResetRequestForSchool,
  listOttQuotaResetRequests,
  rejectOttQuotaResetRequest,
  resolveSchoolForOttQuotaRequest,
} from '../services/ottQuotaResetRequestService.js';

async function loadRequestUser(userId) {
  if (!userId) return null;
  return User.findById(userId).select('fullName username email').lean();
}

export async function createAdminOttQuotaResetRequestHandler(req, res) {
  try {
    const school = await resolveSchoolForOttQuotaRequest({ adminId: req.adminId });
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found for this admin' });
    }
    const user = await loadRequestUser(req.adminId);
    if (!user) return res.status(404).json({ success: false, message: 'Admin user not found' });

    const data = await createOttQuotaResetRequest({
      school,
      user,
      role: 'admin',
      message: req.body?.message,
    });
    res.status(201).json({
      success: true,
      message: 'Quota reset request submitted. Super admin will review it shortly.',
      data,
    });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to submit request' });
  }
}

export async function getAdminOttQuotaResetRequestHandler(req, res) {
  try {
    const school = await resolveSchoolForOttQuotaRequest({ adminId: req.adminId });
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found for this admin' });
    }
    const data = await getPendingOttQuotaResetRequestForSchool(school._id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load request' });
  }
}

export async function createTeacherOttQuotaResetRequestHandler(req, res) {
  try {
    const school = await resolveSchoolForOttQuotaRequest({ teacherId: req.teacherId });
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found for this teacher' });
    }
    const teacherUserId = req.userId || req.user?._id;
    const user = await loadRequestUser(teacherUserId);
    if (!user) return res.status(404).json({ success: false, message: 'Teacher user not found' });

    const data = await createOttQuotaResetRequest({
      school,
      user,
      role: 'teacher',
      message: req.body?.message,
    });
    res.status(201).json({
      success: true,
      message: 'Quota reset request submitted. Super admin will review it shortly.',
      data,
    });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to submit request' });
  }
}

export async function getTeacherOttQuotaResetRequestHandler(req, res) {
  try {
    const school = await resolveSchoolForOttQuotaRequest({ teacherId: req.teacherId });
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found for this teacher' });
    }
    const data = await getPendingOttQuotaResetRequestForSchool(school._id);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load request' });
  }
}

export async function listSuperAdminOttQuotaResetRequestsHandler(req, res) {
  try {
    const status = String(req.query?.status || 'pending').trim() || 'pending';
    const data = await listOttQuotaResetRequests({ status });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list requests' });
  }
}

export async function approveSuperAdminOttQuotaResetRequestHandler(req, res) {
  try {
    const reviewerId = req.userId || req.user?._id;
    const result = await approveOttQuotaResetRequest(req.params.id, reviewerId);
    res.json({
      success: true,
      message: `Approved and reset ${result.reset.deletedCount} download record(s) for ${result.reset.monthKey}`,
      data: result,
    });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to approve request' });
  }
}

export async function rejectSuperAdminOttQuotaResetRequestHandler(req, res) {
  try {
    const reviewerId = req.userId || req.user?._id;
    const data = await rejectOttQuotaResetRequest(
      req.params.id,
      reviewerId,
      req.body?.reviewNote || req.body?.note,
    );
    res.json({ success: true, message: 'Request rejected', data });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to reject request' });
  }
}
