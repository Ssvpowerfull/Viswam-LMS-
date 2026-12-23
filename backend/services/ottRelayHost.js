import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { createRelay } from './ott-relay.js';
import { isActiveSession } from './sessionAuthService.js';
import { getOttRestrictionsForAdmin, resolveSchoolForAdminId } from './ottRestrictionService.js';
import { getOttRestrictionsForStudent, resolveSchoolForStudent } from '../utils/studentOttAccess.js';

let relay = null;

async function schoolIdFor(identity) {
  if (identity.role === 'student') {
    const student = await User.findById(identity.userId).populate('assignedAdmin', 'schoolId').lean();
    const school = await resolveSchoolForStudent(student);
    return school?._id ? String(school._id) : '';
  }
  if (identity.role === 'teacher') {
    const teacher = await Teacher.findById(identity.userId).select('adminId').lean();
    const school = await resolveSchoolForAdminId(teacher?.adminId);
    return school?._id ? String(school._id) : '';
  }
  const school = await resolveSchoolForAdminId(identity.userId);
  return school?._id ? String(school._id) : '';
}

async function restrictionsFor(identity) {
  if (identity.role === 'student') {
    const student = await User.findById(identity.userId).lean();
    return getOttRestrictionsForStudent(student);
  }
  if (identity.role === 'teacher') {
    const teacher = await Teacher.findById(identity.userId).select('adminId').lean();
    return getOttRestrictionsForAdmin(teacher?.adminId);
  }
  return getOttRestrictionsForAdmin(identity.userId);
}

export async function relayIdentityActive(identity) {
  if (!identity?.userId || !identity?.role || !identity?.schoolId) return false;
  const active = await isActiveSession({
    role: identity.role,
    userId: identity.userId,
    sessionId: identity.sessionId,
    productLine: identity.productLine,
  });
  if (!active) return false;
  const schoolId = await schoolIdFor(identity);
  if (!schoolId || schoolId !== String(identity.schoolId)) return false;
  const restrictions = await restrictionsFor(identity);
  return restrictions?.allowCastingEnabled === true;
}

export async function issueRelayTicket(decoded) {
  const role = decoded?.role;
  const userId = String(decoded?.userId || decoded?.id || '');
  if (!['student', 'teacher', 'admin'].includes(role) || !userId) {
    const err = new Error('Casting requires a student, teacher, or school admin account.');
    err.status = 403;
    throw err;
  }
  const identity = {
    role,
    userId,
    sessionId: decoded.sessionId,
    productLine: decoded.productLine,
    schoolId: '',
  };
  identity.schoolId = await schoolIdFor(identity);
  if (!identity.schoolId || !(await relayIdentityActive(identity))) {
    const err = new Error('Casting is not enabled for your school.');
    err.status = 403;
    err.code = 'CASTING_DISABLED';
    throw err;
  }
  identity.account = `${role}:${userId}:${identity.schoolId}`;
  if (!relay) {
    const err = new Error('Casting relay is unavailable.');
    err.status = 503;
    throw err;
  }
  return { ticket: relay.issue(identity), expiresInMs: 15000 };
}

export function attachOttRelay(server) {
  relay = createRelay((identity) => relayIdentityActive(identity));
  relay.attach(server);
  return relay;
}

export function disconnectRelayUser(userId) {
  relay?.disconnectUser(userId);
}

export function verifyRelayBearer(header) {
  const token = String(header || '').replace('Bearer ', '');
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
  } catch {
    return null;
  }
}
