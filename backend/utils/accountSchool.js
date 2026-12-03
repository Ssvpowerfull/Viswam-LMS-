import mongoose from 'mongoose';
import User from '../models/User.js';
import School from '../models/School.js';

function objectId(value) {
  const str = String(value || '').trim();
  return mongoose.Types.ObjectId.isValid(str) ? new mongoose.Types.ObjectId(str) : null;
}

/** School profile for a school-admin login, including older accounts that only have the reverse link. */
export async function findSchoolForAdminId(adminId) {
  const id = objectId(adminId);
  if (!id) return null;
  const admin = await User.findById(id).select('schoolId').lean();
  if (admin?.schoolId) {
    const school = await School.findById(admin.schoolId).lean();
    if (school) return school;
  }
  return School.findOne({ adminUserId: id }).lean();
}

/** Admin logins that own this school (direct link or School.adminUserId). */
export async function adminIdsForSchool(schoolId) {
  const sid = objectId(schoolId);
  if (!sid) return { schoolId: null, adminIds: [] };
  const [school, admins] = await Promise.all([
    School.findById(sid).select('adminUserId').lean(),
    User.find({ role: 'admin', schoolId: sid }).select('_id').lean(),
  ]);
  const ids = new Set(admins.map((row) => String(row._id)));
  if (school?.adminUserId) ids.add(String(school.adminUserId));
  return {
    schoolId: sid,
    adminIds: [...ids].map((id) => objectId(id)).filter(Boolean),
  };
}

/** Students saved with schoolId, plus students that only point at the school admin. */
export function studentRosterFilter(schoolId, adminIds = []) {
  const or = [{ schoolId }];
  if (adminIds.length) or.push({ assignedAdmin: { $in: adminIds } });
  return { role: 'student', isActive: { $ne: false }, $or: or };
}

/** Fill schoolId once so later school queries do not depend on the admin fallback. */
export function rememberStudentSchool(studentId, schoolId) {
  const userId = objectId(studentId);
  const sid = objectId(schoolId);
  if (!userId || !sid) return;
  User.updateOne(
    { _id: userId, role: 'student', $or: [{ schoolId: null }, { schoolId: { $exists: false } }] },
    { $set: { schoolId: sid } },
  ).catch(() => {});
}
