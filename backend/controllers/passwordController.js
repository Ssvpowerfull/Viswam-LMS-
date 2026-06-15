import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { ensurePrimarySuperAdminUsers } from '../services/superAdminOperatorService.js';
import { normalizeLoginId } from '../utils/loginIdentity.js';

function parsePasswordPair(body) {
  const oldPassword = String(body?.oldPassword || '');
  const newPassword = String(body?.newPassword || '').trim();
  if (!oldPassword || !newPassword) {
    throw Object.assign(new Error('Current and new password are required'), { status: 400 });
  }
  if (newPassword.length < 6) {
    throw Object.assign(new Error('New password must be at least 6 characters'), { status: 400 });
  }
  return { oldPassword, newPassword };
}

/** POST /api/auth/change-password — teacher, admin, student, super-admin */
export async function changeOwnPassword(req, res) {
  try {
    const { oldPassword, newPassword } = parsePasswordPair(req.body);
    const role = req.user?.role;
    const authId = req.user?.userId || req.user?.id;

    if (role === 'teacher') {
      const teacher = await Teacher.findById(authId);
      if (!teacher) {
        return res.status(404).json({ success: false, message: 'Teacher account not found' });
      }
      const ok = await bcrypt.compare(oldPassword, teacher.password || '');
      if (!ok) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect' });
      }
      teacher.password = await bcrypt.hash(newPassword, 12);
      await teacher.save();
      return res.json({ success: true, message: 'Password updated successfully' });
    }

    if (role === 'super-admin') {
      await ensurePrimarySuperAdminUsers();
      const username = normalizeLoginId(req.user?.username || req.user?.email);
      let user =
        (authId && authId !== 'super-admin-001' && (await User.findById(authId))) ||
        (username ? await User.findOne({ username, role: 'super-admin' }) : null);
      if (!user && username) {
        user = await User.findOne({ username, role: 'super-admin' });
      }
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'Super admin account not found. Contact platform owner.',
        });
      }
      const ok = await bcrypt.compare(oldPassword, user.password || '');
      if (!ok) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect' });
      }
      user.password = await bcrypt.hash(newPassword, 12);
      await user.save();
      return res.json({ success: true, message: 'Password updated successfully' });
    }

    const user = await User.findById(authId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found' });
    }
    const ok = await bcrypt.compare(oldPassword, user.password || '');
    if (!ok) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect' });
    }
    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();
    return res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: error.message || 'Failed to change password',
    });
  }
}
