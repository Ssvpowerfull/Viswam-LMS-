import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import School from '../models/School.js';
import LoginEvent from '../models/LoginEvent.js';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';
import { dayKeyFor, isDayKey } from '../utils/moduleUsageTime.js';

const REPORT_ROLES = new Set(['student', 'teacher', 'admin']);
const REPORT_TIMEZONE = DEFAULT_MODULE_USAGE_TIMEZONE;

function idOf(value) {
  if (!value) return '';
  return String(value._id || value);
}

function zoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) === 24 ? 0 : Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - date.getTime();
}

/** [start, end) UTC instants for a calendar day in the report timezone. */
export function utcRangeForDayKey(dayKey, timeZone = REPORT_TIMEZONE) {
  const [year, month, day] = String(dayKey).split('-').map(Number);
  const startLocal = Date.UTC(year, month - 1, day, 0, 0, 0);
  const endLocal = Date.UTC(year, month - 1, day + 1, 0, 0, 0);
  const start = startLocal - zoneOffsetMs(new Date(startLocal), timeZone);
  const end = endLocal - zoneOffsetMs(new Date(endLocal), timeZone);
  return { start: new Date(start), end: new Date(end) };
}

async function resolveLoginSchool(doc, role) {
  const directId = doc?.schoolId ? idOf(doc.schoolId) : '';
  const adminId = role === 'admin' ? idOf(doc?._id) : idOf(doc?.adminId || doc?.assignedAdmin);
  const schoolIds = [];
  if (directId && mongoose.Types.ObjectId.isValid(directId)) schoolIds.push(directId);

  let admin = null;
  if (!directId && adminId && mongoose.Types.ObjectId.isValid(adminId)) {
    admin = await User.findById(adminId).select('schoolId schoolName').lean();
    if (admin?.schoolId) schoolIds.push(String(admin.schoolId));
  }

  let school = null;
  if (schoolIds.length) {
    school = await School.findById(schoolIds[0]).select('name').lean();
  }
  if (!school && adminId && mongoose.Types.ObjectId.isValid(adminId)) {
    school = await School.findOne({ adminUserId: adminId }).select('name').lean();
  }

  const schoolId = school?._id || (schoolIds[0] ? schoolIds[0] : null);
  const schoolName =
    school?.name ||
    doc?.schoolName ||
    admin?.schoolName ||
    doc?.school ||
    '';
  return {
    schoolId: schoolId && mongoose.Types.ObjectId.isValid(String(schoolId)) ? schoolId : null,
    schoolName: String(schoolName || '').trim(),
  };
}

/**
 * Persist one successful student, teacher, or school-admin login.
 * Failures are logged and never block sign-in.
 */
export async function recordLoginEvent(doc, role) {
  const userRole = String(role || doc?.role || '').trim();
  if (!doc?._id || !REPORT_ROLES.has(userRole)) return;
  try {
    const loggedInAt = doc.lastLogin instanceof Date ? doc.lastLogin : new Date();
    const school = await resolveLoginSchool(doc, userRole);
    await LoginEvent.create({
      userId: doc._id,
      role: userRole,
      username: doc.username || '',
      fullName: doc.fullName || '',
      email: doc.email || '',
      schoolId: school.schoolId,
      schoolName: school.schoolName,
      loggedInAt,
      dayKey: dayKeyFor(loggedInAt, REPORT_TIMEZONE),
    });
  } catch (err) {
    console.warn('login event skipped:', err?.message || err);
  }
}

function displayName(row) {
  return row?.fullName || row?.username || row?.email || 'User';
}

function rowFromEvent(group) {
  const latest = group.latest;
  return {
    userId: String(latest.userId),
    role: latest.role,
    name: displayName(latest),
    username: latest.username || '',
    email: latest.email || '',
    schoolId: latest.schoolId ? String(latest.schoolId) : '',
    schoolName: latest.schoolName || '',
    loggedInAt: latest.loggedInAt,
    loginCount: group.count,
  };
}

async function schoolLookup(adminIds, schoolIds) {
  const adminIdList = [...adminIds].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const schoolIdList = [...schoolIds].filter((id) => mongoose.Types.ObjectId.isValid(id));
  const [admins, schoolsById, schoolsByAdmin] = await Promise.all([
    adminIdList.length
      ? User.find({ _id: { $in: adminIdList } }).select('schoolId schoolName').lean()
      : [],
    schoolIdList.length
      ? School.find({ _id: { $in: schoolIdList } }).select('name adminUserId').lean()
      : [],
    adminIdList.length
      ? School.find({ adminUserId: { $in: adminIdList } }).select('name adminUserId').lean()
      : [],
  ]);
  const adminById = new Map(admins.map((row) => [String(row._id), row]));
  const schoolNameById = new Map(schoolsById.map((row) => [String(row._id), row.name || '']));
  const schoolByAdmin = new Map(
    schoolsByAdmin
      .filter((row) => row.adminUserId)
      .map((row) => [String(row.adminUserId), row]),
  );
  for (const admin of admins) {
    if (admin.schoolId && !schoolNameById.has(String(admin.schoolId))) {
      schoolIds.add(String(admin.schoolId));
    }
  }
  const missing = [...schoolIds].filter(
    (id) => mongoose.Types.ObjectId.isValid(id) && !schoolNameById.has(id),
  );
  if (missing.length) {
    const extra = await School.find({ _id: { $in: missing } }).select('name').lean();
    for (const row of extra) schoolNameById.set(String(row._id), row.name || '');
  }
  return { adminById, schoolNameById, schoolByAdmin };
}

function schoolForUser(user, lookup) {
  if (user.schoolId && lookup.schoolNameById.has(String(user.schoolId))) {
    return { schoolId: String(user.schoolId), schoolName: lookup.schoolNameById.get(String(user.schoolId)) };
  }
  const adminId = user.role === 'admin' ? String(user._id) : idOf(user.assignedAdmin);
  const admin = adminId ? lookup.adminById.get(adminId) : null;
  const fromAdminSchool = admin?.schoolId ? lookup.schoolNameById.get(String(admin.schoolId)) : '';
  if (admin?.schoolId && fromAdminSchool) {
    return { schoolId: String(admin.schoolId), schoolName: fromAdminSchool };
  }
  const school = adminId ? lookup.schoolByAdmin.get(adminId) : null;
  if (school) return { schoolId: String(school._id), schoolName: school.name || '' };
  return { schoolId: user.schoolId ? String(user.schoolId) : '', schoolName: user.schoolName || admin?.schoolName || '' };
}

function schoolForTeacher(teacher, lookup) {
  const adminId = idOf(teacher.adminId);
  const admin = adminId ? lookup.adminById.get(adminId) : null;
  if (admin?.schoolId && lookup.schoolNameById.has(String(admin.schoolId))) {
    return {
      schoolId: String(admin.schoolId),
      schoolName: lookup.schoolNameById.get(String(admin.schoolId)),
    };
  }
  const school = adminId ? lookup.schoolByAdmin.get(adminId) : null;
  if (school) return { schoolId: String(school._id), schoolName: school.name || '' };
  return { schoolId: '', schoolName: teacher.school || admin?.schoolName || '' };
}

/**
 * Users who signed in on `date` (Asia/Kolkata). Each person is listed once.
 * Sign-ins recorded before this ledger existed are included only when that
 * day is still the account's latest login.
 */
export async function getDailyLoginReport(date) {
  const dayKey = String(date || '').trim();
  if (!isDayKey(dayKey)) {
    throw Object.assign(new Error('Choose a date as YYYY-MM-DD'), { status: 400 });
  }

  const events = await LoginEvent.find({ dayKey })
    .select('userId role username fullName email schoolId schoolName loggedInAt')
    .sort({ loggedInAt: -1 })
    .lean();

  const grouped = new Map();
  for (const event of events) {
    const key = `${event.role}:${event.userId}`;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, { latest: event, count: 1 });
    } else {
      existing.count += 1;
    }
  }

  const rows = [...grouped.values()].map(rowFromEvent);
  const seen = new Set(rows.map((row) => `${row.role}:${row.userId}`));
  const { start, end } = utcRangeForDayKey(dayKey);

  const [users, teachers] = await Promise.all([
    User.find({
      role: { $in: ['student', 'teacher', 'admin'] },
      lastLogin: { $gte: start, $lt: end },
    })
      .select('fullName username email role lastLogin schoolId schoolName assignedAdmin')
      .lean(),
    Teacher.find({ lastLogin: { $gte: start, $lt: end } })
      .select('fullName username email lastLogin adminId school')
      .lean(),
  ]);

  const pendingUsers = users.filter((user) => !seen.has(`${user.role || 'student'}:${user._id}`));
  const pendingUserIds = new Set(pendingUsers.map((user) => String(user._id)));
  const pendingTeachers = teachers.filter(
    (teacher) => !seen.has(`teacher:${teacher._id}`) && !pendingUserIds.has(String(teacher._id)),
  );
  const adminIds = new Set();
  const schoolIds = new Set();
  for (const user of pendingUsers) {
    if (user.schoolId) schoolIds.add(String(user.schoolId));
    const adminId = user.role === 'admin' ? String(user._id) : idOf(user.assignedAdmin);
    if (adminId) adminIds.add(adminId);
  }
  for (const teacher of pendingTeachers) {
    const adminId = idOf(teacher.adminId);
    if (adminId) adminIds.add(adminId);
  }
  const lookup = await schoolLookup(adminIds, schoolIds);

  for (const user of pendingUsers) {
    const school = schoolForUser(user, lookup);
    rows.push({
      userId: String(user._id),
      role: user.role,
      name: displayName(user),
      username: user.username || '',
      email: user.email || '',
      schoolId: school.schoolId,
      schoolName: school.schoolName,
      loggedInAt: user.lastLogin,
      loginCount: 1,
    });
  }
  for (const teacher of pendingTeachers) {
    const school = schoolForTeacher(teacher, lookup);
    rows.push({
      userId: String(teacher._id),
      role: 'teacher',
      name: displayName(teacher),
      username: teacher.username || '',
      email: teacher.email || '',
      schoolId: school.schoolId,
      schoolName: school.schoolName,
      loggedInAt: teacher.lastLogin,
      loginCount: 1,
    });
  }

  rows.sort((a, b) => {
    const at = new Date(b.loggedInAt).getTime() - new Date(a.loggedInAt).getTime();
    if (at) return at;
    return a.name.localeCompare(b.name);
  });

  const countRole = (role) => rows.filter((row) => row.role === role).length;
  return {
    date: dayKey,
    timezone: REPORT_TIMEZONE,
    userCount: rows.length,
    studentCount: countRole('student'),
    teacherCount: countRole('teacher'),
    schoolLoginCount: countRole('admin'),
    users: rows.map((row) => ({
      ...row,
      loggedInAt: row.loggedInAt ? new Date(row.loggedInAt).toISOString() : null,
    })),
  };
}
