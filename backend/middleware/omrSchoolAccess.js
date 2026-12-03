import Teacher from '../models/Teacher.js';
import User from '../models/User.js';
import { collectSchoolProductCodes, schoolHasOmrAccess } from '../utils/productCatalogMatch.js';

async function schoolProductCodesForRequest(req) {
  const role = req.user?.role;
  const userId = req.userId || req.user?.userId || req.user?.id;
  if (role === 'admin') {
    const admin = await User.findById(userId)
      .select('productCodes primaryProductCode productAssignments')
      .lean();
    return collectSchoolProductCodes(admin);
  }
  if (role === 'teacher') {
    const teacher = await Teacher.findById(userId).select('adminId').lean();
    if (!teacher?.adminId) return [];
    const admin = await User.findById(teacher.adminId)
      .select('productCodes primaryProductCode productAssignments')
      .lean();
    return collectSchoolProductCodes(admin);
  }
  if (role === 'student') {
    const student = await User.findById(userId).select('assignedAdmin').lean();
    if (!student?.assignedAdmin) return [];
    const admin = await User.findById(student.assignedAdmin)
      .select('productCodes primaryProductCode productAssignments')
      .lean();
    return collectSchoolProductCodes(admin);
  }
  return [];
}

/** Block OMR for schools licensed only for EEL. Super-admin routes do not use this. */
export async function requireSchoolOmrAccess(req, res, next) {
  try {
    if (req.user?.role === 'super-admin') return next();
    const codes = await schoolProductCodesForRequest(req);
    if (schoolHasOmrAccess(codes)) return next();
    return res.status(403).json({
      success: false,
      message: 'OMR is available only for schools licensed for a product other than EEL.',
    });
  } catch (err) {
    console.error('requireSchoolOmrAccess', err);
    return res.status(500).json({ success: false, message: 'Could not check OMR access' });
  }
}
