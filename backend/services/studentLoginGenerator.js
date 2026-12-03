import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import StudentAccountAuditLog from '../models/StudentAccountAuditLog.js';
import { getSchoolLetterPrefix } from './abacusUsername.js';
import { assertCanEnrollStudentInClass, getClassCapacityStatus } from './productLicenseService.js';
import { resolveAdminLicensedProductCode } from './adminProductLicense.js';

const ADMIN_SCHOOL_CONTEXT_SELECT =
  'board schoolName schoolCode role fullName email primaryProductCode productCodes productAssignments schoolId';

const SPECIAL = '!@#$%&*';

const LEGACY_SUPER_ADMIN_ID = 'super-admin-001';

/** Skip legacy super-admin string ids and other non-ObjectId actor values. */
export function resolveActorObjectId(actorId) {
  if (actorId == null || actorId === '') return null;
  const id = String(actorId);
  if (id === LEGACY_SUPER_ADMIN_ID) return null;
  if (!mongoose.Types.ObjectId.isValid(id) || !/^[a-fA-F0-9]{24}$/.test(id)) return null;
  return id;
}

function randomInt(max) {
  return crypto.randomInt(0, max);
}

export function generateSecureTempPassword(length = 8) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits + SPECIAL;

  const chars = [
    upper[randomInt(upper.length)],
    lower[randomInt(lower.length)],
    digits[randomInt(digits.length)],
    SPECIAL[randomInt(SPECIAL.length)],
  ];

  for (let i = chars.length; i < length; i++) {
    chars.push(all[randomInt(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

function normalizeClassDigits(classNumber) {
  const raw = String(classNumber || '').replace(/\D/g, '');
  return raw || '0';
}

function usernameBaseForClass(admin, classNumber) {
  const school4 = getSchoolLetterPrefix({
    name: admin.schoolName,
    schoolCode: admin.schoolCode,
  });
  const cls = normalizeClassDigits(classNumber);
  return `${school4}${cls}`;
}

function registrationPrefix(admin) {
  const school4 = getSchoolLetterPrefix({
    name: admin.schoolName,
    schoolCode: admin.schoolCode,
  });
  const year = new Date().getFullYear();
  return `${school4}${year}`;
}

async function maxUsernameSequence(base) {
  const escaped = String(base).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}(\\d{4})$`, 'i');
  const prefix = new RegExp(`^${escaped}`, 'i');

  const users = await User.find({ username: prefix }).select('username').lean();
  const teachers = await Teacher.find({ username: prefix }).select('username').lean();

  let max = 0;
  for (const row of [...users, ...teachers]) {
    const m = String(row.username || '').match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

async function maxRegistrationSequence(adminId, prefix) {
  const escaped = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}(\\d{5})$`, 'i');

  const rows = await User.find({
    assignedAdmin: adminId,
    registrationNumber: new RegExp(`^${escaped}`, 'i'),
  })
    .select('registrationNumber')
    .lean();

  let max = 0;
  for (const row of rows) {
    const m = String(row.registrationNumber || '').match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

async function allocateLmsStudentUsername(admin, classNumber, startSeq = null) {
  const base = usernameBaseForClass(admin, classNumber);
  let seq = startSeq != null ? startSeq : await maxUsernameSequence(base);

  for (let attempt = 0; attempt < 10000; attempt++) {
    seq += 1;
    const candidate = `${base}${String(seq).padStart(4, '0')}`.toLowerCase();
    const takenUser = await User.findOne({ username: candidate }).select('_id').lean();
    const takenTeacher = await Teacher.findOne({ username: candidate }).select('_id').lean();
    if (!takenUser && !takenTeacher) {
      return { username: candidate, displayUsername: candidate.toUpperCase(), nextSeq: seq };
    }
  }
  throw new Error('Username allocation limit reached');
}

async function allocateRegistrationNumber(adminId, admin) {
  const prefix = registrationPrefix(admin);
  let seq = await maxRegistrationSequence(adminId, prefix);

  for (let attempt = 0; attempt < 10000; attempt++) {
    seq += 1;
    const candidate = `${prefix}${String(seq).padStart(5, '0')}`.toUpperCase();
    const taken = await User.findOne({ registrationNumber: candidate }).select('_id').lean();
    if (!taken) return candidate;
  }
  throw new Error('Registration number allocation limit reached');
}

export function buildGeneratedStudentsCsv(rows) {
  const includeAbacus = rows.some((row) => row.category || row.level);
  const headers = [
    'RegistrationNo',
    'StudentID',
    'School',
    'Class',
    'Section',
    'Username',
    'TemporaryPassword',
    'Status',
    'CreatedDate',
    ...(includeAbacus ? ['AbacusCategory', 'AbacusLevel'] : []),
  ];
  const lines = [headers.join(',')];
  for (const row of rows) {
    const classLabel = `${row.classNumber || ''}${row.section || ''}`;
    lines.push(
      [
        row.registrationNumber,
        row.studentId,
        csvEscape(row.school),
        csvEscape(classLabel),
        csvEscape(row.section || ''),
        row.username,
        row.password,
        row.status || 'Active',
        row.createdDate || '',
        ...(includeAbacus
          ? [csvEscape(row.category || ''), csvEscape(row.level || '')]
          : []),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

function csvEscape(value) {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function logStudentAccountAudit({
  action,
  actorId,
  actorRole,
  schoolAdminId,
  studentId,
  metadata = {},
}) {
  try {
    await StudentAccountAuditLog.create({
      action,
      actorId: resolveActorObjectId(actorId),
      actorRole: actorRole || '',
      schoolAdminId: schoolAdminId || null,
      studentId: studentId || null,
      metadata,
    });
  } catch (err) {
    console.warn('Audit log skipped:', err?.message || err);
  }
}

export async function resolveGenerationCount({ adminId, classId, generationMode, count, productCode }) {
  const capacity = await getClassCapacityStatus(adminId, classId, productCode);
  if (!capacity.licensed) {
    throw new Error('This class is not licensed for the selected product.');
  }
  if (capacity.isFull && generationMode !== 'count') {
    throw new Error(`Student limit reached for ${capacity.assignmentLabel || 'this class'}.`);
  }

  const remaining = capacity.remaining || 0;
  if (generationMode === 'section' || generationMode === 'entire_class') {
    if (remaining <= 0) {
      throw new Error(`No remaining slots for ${capacity.assignmentLabel || 'this class'}.`);
    }
    return remaining;
  }

  const n = Math.max(1, Math.floor(Number(count) || 0));
  if (n > remaining) {
    throw new Error(
      `Cannot generate ${n} students. Only ${remaining} slot(s) remaining for ${capacity.assignmentLabel || 'this class'}.`,
    );
  }
  return n;
}

export async function generateStudentAccounts({
  adminId,
  classId,
  generationMode,
  count,
  generatedBy,
  generatedByRole = 'super-admin',
  createdBySuperAdminId,
  createdBySuperAdminUsername,
  abacusEnabled = false,
  category = '',
  level = '',
}) {
  if (!mongoose.Types.ObjectId.isValid(adminId)) {
    throw new Error('Invalid school admin id');
  }
  if (!mongoose.Types.ObjectId.isValid(classId)) {
    throw new Error('Class is required');
  }

  const validAdminId = new mongoose.Types.ObjectId(String(adminId));
  const admin = await User.findById(validAdminId).select(ADMIN_SCHOOL_CONTEXT_SELECT).lean();
  if (!admin || admin.role !== 'admin') {
    throw new Error('School admin not found');
  }

  const classDoc = await Class.findOne({
    _id: classId,
    assignedAdmin: validAdminId,
    isActive: { $ne: false },
  }).lean();
  if (!classDoc) {
    throw new Error('Class not found for this school');
  }

  const productCode = await resolveAdminLicensedProductCode(admin, classDoc.productCode);
  if (!productCode) {
    throw new Error('School has no licensed product for student enrollment');
  }

  const adminHasAbacus = (admin.productCodes || []).some((c) =>
    /abacus/i.test(String(c || '').trim()),
  );
  const wantsAbacus = Boolean(abacusEnabled) || /abacus/i.test(String(productCode || ''));
  const abacusCategory = String(category || '').trim();
  const abacusLevel = String(level || '').trim();

  if (adminHasAbacus && wantsAbacus) {
    if (!abacusCategory || !abacusLevel) {
      throw new Error('Abacus category and level are required when generating students with Abacus access');
    }
  }

  const resolvedGeneratedBy = resolveActorObjectId(generatedBy);
  const resolvedCreatedBySuperAdminId =
    resolveActorObjectId(createdBySuperAdminId) ?? resolvedGeneratedBy;

  const resolvedCount = await resolveGenerationCount({
    adminId: validAdminId,
    classId,
    generationMode,
    count,
    productCode,
  });

  const syncAbacus =
    adminHasAbacus && wantsAbacus && abacusCategory && abacusLevel
      ? (await import('./abacusService.js')).syncLmsPersonToAbacus
      : null;

  const created = [];
  const now = new Date();
  let usernameSeq = await maxUsernameSequence(
    usernameBaseForClass(admin, classDoc.classNumber),
  );

  for (let i = 0; i < resolvedCount; i++) {
    await assertCanEnrollStudentInClass(validAdminId, classId, productCode);

    const registrationNumber = await allocateRegistrationNumber(validAdminId, admin);
    const { username, displayUsername, nextSeq } = await allocateLmsStudentUsername(
      admin,
      classDoc.classNumber,
      usernameSeq,
    );
    usernameSeq = nextSeq;

    const plainPassword = generateSecureTempPassword(8);
    const hashedPassword = await bcrypt.hash(plainPassword, 12);
    const placeholderName = `Student ${registrationNumber}`;

    const student = new User({
      username,
      password: hashedPassword,
      fullName: placeholderName,
      role: 'student',
      isActive: true,
      classNumber: String(classDoc.classNumber || '').trim(),
      board: admin.board,
      primaryProductCode: productCode,
      licensedProductCode: productCode,
      schoolName: admin.schoolName || '',
      schoolId: admin.schoolId || null,
      assignedAdmin: validAdminId,
      assignedClass: classDoc._id,
      registrationNumber,
      firstLogin: true,
      profileCompleted: false,
      temporaryPassword: true,
      generatedAt: now,
      generatedBy: resolvedGeneratedBy,
      createdBySuperAdminId: resolvedCreatedBySuperAdminId,
      createdBySuperAdminUsername: createdBySuperAdminUsername || '',
    });

    await student.save();

    if (syncAbacus) {
      try {
        await syncAbacus(validAdminId, 'student', {
          fullName: placeholderName,
          username,
          password: plainPassword,
          className: String(classDoc.classNumber || '').trim(),
          category: abacusCategory,
          level: abacusLevel,
        });
      } catch (abacusErr) {
        await User.findByIdAndDelete(student._id);
        throw new Error(
          abacusErr?.message ||
            'Failed to assign Abacus category/level for a generated student',
        );
      }
    }

    const row = {
      studentId: String(student._id),
      registrationNumber,
      username: displayUsername,
      password: plainPassword,
      classNumber: classDoc.classNumber,
      section: classDoc.section || 'A',
      school: admin.schoolName || '',
      status: 'Active',
      createdDate: now.toISOString().slice(0, 10),
      ...(syncAbacus
        ? { category: abacusCategory, level: abacusLevel }
        : {}),
    };
    created.push(row);

    await logStudentAccountAudit({
      action: 'STUDENTS_GENERATED',
      actorId: generatedBy,
      actorRole: generatedByRole,
      schoolAdminId: validAdminId,
      studentId: student._id,
      metadata: {
        registrationNumber,
        username: displayUsername,
        classId: String(classId),
        generationMode,
        ...(syncAbacus
          ? { abacusCategory, abacusLevel }
          : {}),
      },
    });
  }

  const csv = buildGeneratedStudentsCsv(created);
  return { created, csv, count: created.length };
}

export async function regenerateTemporaryPasswords(studentIds, { adminId, actorId, actorRole }) {
  const validAdminId = new mongoose.Types.ObjectId(String(adminId));
  const ids = studentIds
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(String(id)));

  const students = await User.find({
    _id: { $in: ids },
    assignedAdmin: validAdminId,
    role: 'student',
    generatedAt: { $ne: null },
  });

  const rows = [];
  for (const student of students) {
    const plainPassword = generateSecureTempPassword(8);
    student.password = await bcrypt.hash(plainPassword, 12);
    student.temporaryPassword = true;
    student.firstLogin = true;
    student.profileCompleted = false;
    await student.save();

    const classDoc = student.assignedClass
      ? await Class.findById(student.assignedClass).select('classNumber section').lean()
      : null;

    rows.push({
      studentId: String(student._id),
      registrationNumber: student.registrationNumber || '',
      username: (student.username || '').toUpperCase(),
      password: plainPassword,
      classNumber: classDoc?.classNumber || student.classNumber,
      section: classDoc?.section || '',
      school: student.schoolName || '',
      status: student.isActive ? 'Active' : 'Disabled',
      createdDate: new Date().toISOString().slice(0, 10),
    });

    await logStudentAccountAudit({
      action: 'TEMP_PASSWORD_RESET',
      actorId,
      actorRole,
      schoolAdminId: validAdminId,
      studentId: student._id,
      metadata: { registrationNumber: student.registrationNumber },
    });
  }

  return { rows, csv: buildGeneratedStudentsCsv(rows) };
}
