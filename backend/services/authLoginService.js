import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { SUPER_ADMIN_CREDENTIALS_LIST } from '../constants/superAdminConstants.js';
import {
  buildAccountLookupFilter,
  resolveLoginIdFromBody,
  matchSuperAdminCredential,
} from '../utils/loginIdentity.js';
import { issueReceiverSession, rotateActiveSession } from './sessionAuthService.js';
import {
  attachPortalProductsToUserPayload,
  resolvePortalProductAccess,
  resolveStudentPortalProducts,
  resolveTeacherPortalProducts,
} from './userProductAccessService.js';
import { collectSchoolProductCodes } from '../utils/productCatalogMatch.js';
import { recordLoginEvent } from './loginEventService.js';

function jwtSecret() {
  return process.env.JWT_SECRET || 'your-secret-key';
}

function jwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN || '30d';
}

async function touchLastLogin(doc) {
  if (!doc) return;
  try {
    doc.lastLogin = new Date();
    await doc.save();
  } catch (err) {
    console.warn('lastLogin update skipped:', err?.message || err);
  }
}

const REFRESH_GRACE_MS = 90 * 24 * 60 * 60 * 1000;

async function signAccountToken(payload, opts = {}) {
  const userId = payload.userId || payload.id;
  const receiver = opts.receiver === true;
  const rotated = !opts.sessionId && !receiver;
  const sessionId =
    opts.sessionId ||
    (receiver
      ? await issueReceiverSession(payload.role, userId, payload.productLine)
      : await rotateActiveSession(payload.role, userId, payload.productLine));
  if (receiver) payload = { ...payload, receiver: true };
  if (rotated) {
    // A fresh login supersedes older devices — stop their module usage clocks
    // so the superseded tab cannot keep billing time.
    try {
      const { endAllModuleUsageSessionsForUser } = await import('./moduleUsageService.js');
      await endAllModuleUsageSessionsForUser(userId, 'superseded');
    } catch (err) {
      console.warn('module usage cleanup on login skipped:', err?.message || err);
    }
  }
  return jwt.sign({ ...payload, sessionId }, jwtSecret(), { expiresIn: jwtExpiresIn() });
}

async function superAdminToken(cred) {
  const username = cred.username || cred.email;
  return signAccountToken({
    id: 'super-admin-001',
    userId: 'super-admin-001',
    username,
    email: cred.email || '',
    fullName: cred.fullName,
    role: 'super-admin',
    isSuperAdminOwner: true,
    superAdminModules: null,
  });
}

function superAdminUser(cred) {
  const username = cred.username || cred.email;
  return {
    id: 'super-admin-001',
    _id: 'super-admin-001',
    username,
    email: cred.email || '',
    fullName: cred.fullName,
    role: 'super-admin',
    isSuperAdminOwner: true,
    superAdminModules: null,
  };
}

/**
 * Shared username + password login (super-admin, teacher, student, school admin).
 */
export async function authenticateWithUsernamePassword(reqBody) {
  const receiverLogin = reqBody?.receiver === true;
  const loginId = resolveLoginIdFromBody(reqBody);
  const password = String(reqBody?.password || '');

  if (!loginId || !password) {
    return { status: 400, body: { success: false, message: 'Username and password are required' } };
  }

  const superCred = matchSuperAdminCredential(SUPER_ADMIN_CREDENTIALS_LIST, loginId, password);
  if (superCred) {
    try {
      await import('../services/superAdminOperatorService.js').then((m) => m.ensurePrimarySuperAdminUsers());
    } catch (syncErr) {
      console.warn('Super admin account sync skipped:', syncErr?.message || syncErr);
    }
    const username = superCred.username || superCred.email;
    const dbUser = await User.findOne({
      username: String(username || '').toLowerCase().trim(),
      role: 'super-admin',
      isActive: { $ne: false },
    });
    if (dbUser) {
      const ok = await bcrypt.compare(password, dbUser.password || '');
      if (!ok) {
        // DB account exists — its (possibly changed) password is the only truth.
        // Never fall back to the hardcoded bootstrap credential here, or old
        // passwords keep working after a password change.
        return { status: 401, body: { success: false, message: 'Invalid username or password' } };
      }
      dbUser.lastLogin = new Date();
      await touchLastLogin(dbUser);
      const token = await signAccountToken({
        userId: dbUser._id.toString(),
        id: dbUser._id.toString(),
        username: dbUser.username,
        email: dbUser.email || '',
        fullName: dbUser.fullName,
        role: 'super-admin',
        isSuperAdminOwner: !!dbUser.isSuperAdminOwner,
        superAdminModules: dbUser.superAdminModules || null,
      });
      return {
        status: 200,
        body: {
          success: true,
          token,
          user: {
            id: dbUser._id.toString(),
            _id: dbUser._id.toString(),
            username: dbUser.username,
            email: dbUser.email || '',
            fullName: dbUser.fullName,
            role: 'super-admin',
            isSuperAdminOwner: !!dbUser.isSuperAdminOwner,
            superAdminModules: dbUser.superAdminModules || null,
          },
        },
      };
    }
    return {
      status: 200,
      body: {
        success: true,
        token: await superAdminToken(superCred),
        user: superAdminUser(superCred),
      },
    };
  }

  const lookup = buildAccountLookupFilter(loginId);
  const superAdminUserRow = lookup
    ? await User.findOne({ ...lookup, role: 'super-admin', isActive: { $ne: false } })
    : null;
  if (superAdminUserRow) {
    const ok = await bcrypt.compare(password, superAdminUserRow.password || '');
    if (ok) {
      superAdminUserRow.lastLogin = new Date();
      await touchLastLogin(superAdminUserRow);
      const token = await signAccountToken({
        userId: superAdminUserRow._id.toString(),
        id: superAdminUserRow._id.toString(),
        username: superAdminUserRow.username,
        email: superAdminUserRow.email || '',
        fullName: superAdminUserRow.fullName,
        role: 'super-admin',
        isSuperAdminOwner: !!superAdminUserRow.isSuperAdminOwner,
        superAdminModules: superAdminUserRow.superAdminModules || null,
      });
      return {
        status: 200,
        body: {
          success: true,
          token,
          user: {
            id: superAdminUserRow._id.toString(),
            _id: superAdminUserRow._id.toString(),
            username: superAdminUserRow.username,
            email: superAdminUserRow.email || '',
            fullName: superAdminUserRow.fullName,
            role: 'super-admin',
            isSuperAdminOwner: !!superAdminUserRow.isSuperAdminOwner,
            superAdminModules: superAdminUserRow.superAdminModules || null,
          },
        },
      };
    }
  }

  const teacherFilter = buildAccountLookupFilter(loginId);
  const teacher = teacherFilter ? await Teacher.findOne(teacherFilter) : null;
  if (teacher) {
    if (!teacher.isActive) {
      return {
        status: 401,
        body: { success: false, message: 'This teacher account is inactive. Contact your school admin.' },
      };
    }
    const ok = await bcrypt.compare(password, teacher.password || '');
    if (!ok) {
      return { status: 401, body: { success: false, message: 'Invalid username or password' } };
    }
    teacher.lastLogin = new Date();
    await touchLastLogin(teacher);
    await recordLoginEvent(teacher, 'teacher');
      let subjects = [];
      try {
        const withSubjects = await Teacher.findById(teacher._id).populate('subjects');
        subjects = withSubjects?.subjects || [];
      } catch {
        /* optional */
      }
      const access = await resolveTeacherPortalProducts(teacher);
      const schoolAdminId = teacher.adminId ? String(teacher.adminId) : undefined;
      const token = await signAccountToken({
        userId: teacher._id.toString(),
        id: teacher._id.toString(),
        username: teacher.username || teacher.email,
        email: teacher.email || '',
        role: 'teacher',
        adminId: schoolAdminId,
        schoolAdminId,
        availableProducts: { viswam: access.viswam, abacus: access.abacus },
      }, { receiver: receiverLogin });
      return {
        status: 200,
        body: {
          success: true,
          token,
          user: attachPortalProductsToUserPayload(
            {
              id: teacher._id.toString(),
              _id: teacher._id.toString(),
              username: teacher.username || teacher.email,
              email: teacher.email || '',
              fullName: teacher.fullName,
              role: 'teacher',
              adminId: schoolAdminId,
              schoolAdminId,
              subjects,
            },
            access,
          ),
        },
      };
  }

  const userFilter = buildAccountLookupFilter(loginId);
  const user = userFilter ? await User.findOne(userFilter) : null;
  if (!user) {
    const hint =
      loginId === 'viswam'
        ? ' Super-admin login uses username Viswamott-2026 (not Viswam).'
        : '';
    return {
      status: 401,
      body: {
        success: false,
        message: `Invalid username or password.${hint} Use the username set when your account was created.`,
      },
    };
  }

  const ok = await bcrypt.compare(password, user.password || '');
  if (!user.isActive) {
    return {
      status: 401,
      body: { success: false, message: 'This account is inactive. Contact your school admin.' },
    };
  }
  if (!ok) {
    return { status: 401, body: { success: false, message: 'Invalid username or password' } };
  }

  user.lastLogin = new Date();
  if (user.role === 'student' && user.firstLogin && !user.firstLoginAt) {
    user.firstLoginAt = new Date();
    const { logStudentAccountAudit } = await import('./studentLoginGenerator.js');
    await logStudentAccountAudit({
      action: 'FIRST_LOGIN',
      actorId: user._id,
      actorRole: 'student',
      schoolAdminId: user.assignedAdmin,
      studentId: user._id,
      metadata: { username: user.username },
    });
  }
  await touchLastLogin(user);
  await recordLoginEvent(user, user.role);

  const access =
    user.role === 'student'
      ? await resolveStudentPortalProducts(user)
      : user.role === 'admin'
        ? resolvePortalProductAccess(collectSchoolProductCodes(user))
        : { viswam: true, abacus: false, productCodes: [] };

  const token = await signAccountToken({
    userId: user._id.toString(),
    id: user._id.toString(),
    username: user.username || user.email,
    email: user.email || '',
    role: user.role,
    availableProducts: { viswam: access.viswam, abacus: access.abacus },
  }, { receiver: receiverLogin });

  return {
    status: 200,
    body: {
      success: true,
      token,
      user: attachPortalProductsToUserPayload(
        {
          id: user._id.toString(),
          _id: user._id.toString(),
          username: user.username || user.email,
          email: user.email || '',
          fullName: user.fullName,
          role: user.role,
          classNumber: user.classNumber,
          board: user.board,
          firstLogin: user.firstLogin === true,
          profileCompleted: user.profileCompleted === true,
          temporaryPassword: user.temporaryPassword === true,
        },
        access,
      ),
    },
  };
}

/**
 * Issue a fresh JWT for an existing login (stay signed in on mobile / web).
 * Keeps the same server session id — only password login rotates sessions.
 */
export async function refreshAccessToken(bearerToken) {
  const raw = String(bearerToken || '').trim();
  if (!raw) {
    return { status: 401, body: { success: false, message: 'No token provided' } };
  }

  let decoded;
  try {
    decoded = jwt.verify(raw, jwtSecret());
  } catch (err) {
    if (err?.name !== 'TokenExpiredError') {
      return { status: 401, body: { success: false, message: 'Invalid or expired token.' } };
    }
    try {
      decoded = jwt.verify(raw, jwtSecret(), { ignoreExpiration: true });
    } catch {
      return { status: 401, body: { success: false, message: 'Invalid or expired token.' } };
    }
    const expiredAt = (decoded.exp || 0) * 1000;
    if (expiredAt && Date.now() - expiredAt > REFRESH_GRACE_MS) {
      return {
        status: 401,
        body: { success: false, message: 'Session expired. Please log in again.' },
      };
    }
  }

  const { isActiveSession } = await import('./sessionAuthService.js');
  const active = await isActiveSession(decoded);
  if (!active) {
    return {
      status: 401,
      body: {
        success: false,
        code: 'SESSION_SUPERSEDED',
        message:
          'Your session ended because this account signed in on another device or browser. Please log in again.',
      },
    };
  }

  const userId = decoded.userId || decoded.id;
  const token = await signAccountToken(
    {
      userId,
      id: userId,
      username: decoded.username,
      email: decoded.email || '',
      fullName: decoded.fullName,
      role: decoded.role,
      adminId: decoded.adminId,
      schoolAdminId: decoded.schoolAdminId || decoded.adminId,
      assignedAdmin: decoded.assignedAdmin,
      availableProducts: decoded.availableProducts,
      productLine: decoded.productLine,
      abacusSchoolId: decoded.abacusSchoolId,
      isSuperAdminOwner: decoded.isSuperAdminOwner,
      superAdminModules: decoded.superAdminModules,
      receiver: decoded.receiver === true,
    },
    { sessionId: decoded.sessionId, receiver: decoded.receiver === true },
  );

  return { status: 200, body: { success: true, token } };
}
