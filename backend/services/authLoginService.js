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
import { rotateActiveSession } from './sessionAuthService.js';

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

async function tryAbacusLogin(loginId, password) {
  const { findAbacusTeacherForLogin, findAbacusStudentForLogin } = await import(
    './abacusCsvImport.js'
  );
  const { normalizeAbacusLogin } = await import('../constants/abacusCatalog.js');
  const { emailToUsername } = await import('./abacusUsername.js');

  const publicAbacusUser = (doc, role, extra = {}) => {
    const id = doc._id.toString();
    const login = normalizeAbacusLogin(doc.email);
    return {
      id,
      username: doc.username || emailToUsername(doc.email),
      email: login,
      fullName: doc.fullName,
      role,
      productLine: 'ABACUS',
      category: doc.category,
      level: doc.level,
      ...extra,
    };
  };

  const teacher = await findAbacusTeacherForLogin(loginId, password);
  if (teacher) {
    const id = teacher._id.toString();
    const login = normalizeAbacusLogin(teacher.email);
    const token = await signAccountToken({
      userId: id,
      id,
      email: login,
      role: 'teacher',
      productLine: 'ABACUS',
      abacusSchoolId: teacher.schoolId.toString(),
    });
    return {
      status: 200,
      body: { success: true, token, user: publicAbacusUser(teacher, 'teacher') },
    };
  }

  const student = await findAbacusStudentForLogin(loginId, password);
  if (student) {
    const id = student._id.toString();
    const login = normalizeAbacusLogin(student.email);
    const token = await signAccountToken({
      userId: id,
      id,
      email: login,
      role: 'student',
      productLine: 'ABACUS',
      abacusSchoolId: student.schoolId.toString(),
    });
    return {
      status: 200,
      body: {
        success: true,
        token,
        user: publicAbacusUser(student, 'student', { className: student.className }),
      },
    };
  }

  return null;
}

const REFRESH_GRACE_MS = 90 * 24 * 60 * 60 * 1000;

async function signAccountToken(payload, opts = {}) {
  const userId = payload.userId || payload.id;
  const sessionId =
    opts.sessionId ||
    (await rotateActiveSession(payload.role, userId, payload.productLine));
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
  };
}

/**
 * Shared username + password login (super-admin, teacher, student, school admin).
 */
export async function authenticateWithUsernamePassword(reqBody) {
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
      if (ok) {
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
      let subjects = [];
      try {
        const withSubjects = await Teacher.findById(teacher._id).populate('subjects');
        subjects = withSubjects?.subjects || [];
      } catch {
        /* optional */
      }
      const token = await signAccountToken({
        userId: teacher._id.toString(),
        id: teacher._id.toString(),
        username: teacher.username || teacher.email,
        email: teacher.email || '',
        role: 'teacher',
      });
      return {
        status: 200,
        body: {
          success: true,
          token,
          user: {
            id: teacher._id.toString(),
            _id: teacher._id.toString(),
            username: teacher.username || teacher.email,
            email: teacher.email || '',
            fullName: teacher.fullName,
            role: 'teacher',
            subjects,
          },
        },
      };
  }

  const userFilter = buildAccountLookupFilter(loginId);
  const user = userFilter ? await User.findOne(userFilter) : null;
  if (!user) {
    const abacusResult = await tryAbacusLogin(loginId, password);
    if (abacusResult) return abacusResult;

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
  await touchLastLogin(user);

  const token = await signAccountToken({
    userId: user._id.toString(),
    id: user._id.toString(),
    username: user.username || user.email,
    email: user.email || '',
    role: user.role,
  });

  return {
    status: 200,
    body: {
      success: true,
      token,
      user: {
        id: user._id.toString(),
        _id: user._id.toString(),
        username: user.username || user.email,
        email: user.email || '',
        fullName: user.fullName,
        role: user.role,
        classNumber: user.classNumber,
        board: user.board,
      },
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
      productLine: decoded.productLine,
      abacusSchoolId: decoded.abacusSchoolId,
      isSuperAdminOwner: decoded.isSuperAdminOwner,
      superAdminModules: decoded.superAdminModules,
    },
    { sessionId: decoded.sessionId },
  );

  return { status: 200, body: { success: true, token } };
}
