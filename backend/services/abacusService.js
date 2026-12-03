import bcrypt from 'bcryptjs';
import AbacusSchool from '../models/AbacusSchool.js';
import AbacusTeacher from '../models/AbacusTeacher.js';
import AbacusStudent from '../models/AbacusStudent.js';
import AbacusCatalog from '../models/AbacusCatalog.js';
import AbacusPracticeResult from '../models/AbacusPracticeResult.js';
import {
  DEFAULT_ABACUS_CATEGORIES,
  formatAllowedAccessSummary,
  getGlobalRank,
  isInvalidCatalogLevel,
  isValidAbacusLogin,
  isWithinRankCeiling,
  normalizeAbacusLogin,
  sanitizeCatalogCategories,
  validateCategoryLevel,
} from '../constants/abacusCatalog.js';
import {
  allocateStudentUsername,
  allocateTeacherUsername,
  assertAbacusLoginAvailable,
  abacusLoginLookupFilter,
  emailToUsername,
  normalizeAbacusIdentityFields,
  previewStudentUsername,
  previewTeacherUsername,
  releaseAbacusLoginIdentity,
  usernameToEmail,
} from './abacusUsername.js';

const CATALOG_ID = 'default';

function applyCatalogSanitize(doc) {
  const before = JSON.stringify(
    doc.categories.map((c) => ({ name: c.name, levels: [...(c.levels || [])] })),
  );
  const sanitized = sanitizeCatalogCategories(
    doc.categories.map((c) => ({ name: c.name, levels: [...(c.levels || [])] })),
  );
  const after = JSON.stringify(sanitized);
  if (before === after) return false;
  doc.categories = sanitized;
  return true;
}

export async function ensureAbacusCatalog() {
  let doc = await AbacusCatalog.findById(CATALOG_ID);
  if (!doc) {
    doc = await AbacusCatalog.create({
      _id: CATALOG_ID,
      categories: DEFAULT_ABACUS_CATEGORIES.map((c) => ({
        name: c.name,
        levels: [...c.levels],
      })),
    });
  } else if (!doc.categories?.length) {
    doc.categories = DEFAULT_ABACUS_CATEGORIES.map((c) => ({
      name: c.name,
      levels: [...c.levels],
    }));
    await doc.save();
  } else {
    const vmPreset = DEFAULT_ABACUS_CATEGORIES.find((c) => c.name === 'Volumes');
    const hasVolumes = doc.categories.some(
      (c) => String(c.name || '').trim().toLowerCase() === 'volumes',
    );
    if (vmPreset && !hasVolumes) {
      doc.categories.push({
        name: vmPreset.name,
        levels: [...vmPreset.levels],
      });
      await doc.save();
    }
  }
  if (applyCatalogSanitize(doc)) {
    await doc.save();
  }
  return doc;
}

export async function getCatalogCategories() {
  const doc = await ensureAbacusCatalog();
  return sanitizeCatalogCategories(
    doc.categories.map((c) => ({
      name: c.name,
      levels: [...(c.levels || [])],
    })),
  );
}

export async function addCatalogCategory(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Category name is required');
  const doc = await ensureAbacusCatalog();
  if (doc.categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error('Category already exists');
  }
  doc.categories.push({ name: trimmed, levels: [] });
  await doc.save();
  return getCatalogCategories();
}

export async function addCatalogLevel(categoryName, levelName) {
  const catName = String(categoryName || '').trim();
  const level = String(levelName || '').trim();
  if (!catName || !level) throw new Error('Category and level are required');
  const doc = await ensureAbacusCatalog();
  const cat = doc.categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
  if (!cat) throw new Error('Category not found');
  const categoryNames = new Set(doc.categories.map((c) => c.name.toLowerCase()));
  if (isInvalidCatalogLevel(level, categoryNames)) {
    throw new Error('Invalid level name');
  }
  if (cat.levels.some((l) => l.toLowerCase() === level.toLowerCase())) {
    throw new Error('Level already exists in this category');
  }
  cat.levels.push(level);
  await doc.save();
  return getCatalogCategories();
}

function formatSchool(row) {
  return {
    id: row._id.toString(),
    name: row.name,
    schoolCode: row.schoolCode,
    contactPerson: row.contactPerson || '',
    phone: row.phone || '',
    place: row.place || '',
    pin: row.pin || '',
    schoolDetails: row.schoolDetails || {},
    notes: row.notes || '',
    category: row.category || '',
    level: row.level || '',
    lmsAdminId: row.lmsAdminId?.toString?.() || (row.lmsAdminId ? String(row.lmsAdminId) : ''),
    isActive: row.isActive !== false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function formatTeacher(row) {
  const username = row.username || emailToUsername(row.email);
  const login = normalizeAbacusLogin(row.email);
  return {
    id: row._id.toString(),
    fullName: row.fullName,
    username,
    email: login,
    phone: row.phone || '',
    category: row.category,
    level: row.level,
    schoolId: row.schoolId?.toString?.() || String(row.schoolId),
    isActive: row.isActive !== false,
    createdAt: row.createdAt,
  };
}

function formatStudent(row, teacherMap = {}) {
  const teacherId = row.teacherId?.toString?.() || (row.teacherId ? String(row.teacherId) : null);
  const teacher = teacherId ? teacherMap[teacherId] : null;
  const username = row.username || emailToUsername(row.email);
  const login = normalizeAbacusLogin(row.email);
  return {
    id: row._id.toString(),
    fullName: row.fullName,
    username,
    email: login,
    className: row.className || '',
    category: row.category,
    level: row.level,
    schoolId: row.schoolId?.toString?.() || String(row.schoolId),
    teacherId: teacherId || null,
    teacherName: teacher?.fullName || '',
    isActive: row.isActive !== false,
    createdAt: row.createdAt,
  };
}

export async function listSchools() {
  const schools = await AbacusSchool.find({ isActive: { $ne: false } })
    .sort({ name: 1 })
    .lean();
  const counts = await Promise.all(
    schools.map(async (s) => {
      const [teachers, students] = await Promise.all([
        AbacusTeacher.countDocuments({ schoolId: s._id, isActive: { $ne: false } }),
        AbacusStudent.countDocuments({ schoolId: s._id, isActive: { $ne: false } }),
      ]);
      return { teachers, students };
    }),
  );
  return schools.map((s, i) => ({
    ...formatSchool(s),
    stats: counts[i],
    loginReady: (counts[i]?.teachers || 0) > 0,
  }));
}

export async function getSchoolById(id) {
  const school = await AbacusSchool.findById(id).lean();
  if (!school) throw new Error('School not found');
  const [teachers, students] = await Promise.all([
    AbacusTeacher.countDocuments({ schoolId: school._id, isActive: { $ne: false } }),
    AbacusStudent.countDocuments({ schoolId: school._id, isActive: { $ne: false } }),
  ]);
  return { ...formatSchool(school), stats: { teachers, students } };
}

export async function getSchoolByLmsAdminId(lmsAdminId) {
  const adminId = String(lmsAdminId || '').trim();
  if (!adminId) return null;

  let school = await AbacusSchool.findOne({ lmsAdminId: adminId, isActive: { $ne: false } }).lean();
  if (!school) {
    const User = (await import('../models/User.js')).default;
    const admin = await User.findById(adminId).select('schoolCode').lean();
    const code = String(admin?.schoolCode || '').trim().toUpperCase();
    if (code) {
      school = await AbacusSchool.findOne({ schoolCode: code, isActive: { $ne: false } }).lean();
    }
  }
  if (!school) return null;
  return getSchoolById(school._id);
}

export async function upsertSchoolForLmsAdmin(lmsAdminId, body) {
  const User = (await import('../models/User.js')).default;
  const admin = await User.findById(lmsAdminId)
    .select('schoolName schoolCode role isActive productCodes')
    .lean();
  if (!admin || admin.role !== 'admin' || admin.isActive === false) {
    throw new Error('LMS school admin not found');
  }

  const codes = (admin.productCodes || []).map((c) => String(c || '').trim().toUpperCase());
  if (!codes.some((c) => /ABACUS/.test(c))) {
    throw new Error('Assign the ABACUS product to this school in School Management first');
  }

  const categories = await getCatalogCategories();
  const catCheck = validateCategoryLevel(
    categories,
    String(body.category || '').trim(),
    String(body.level || '').trim(),
  );
  if (!catCheck.ok) throw new Error(catCheck.message);

  const schoolCode = String(admin.schoolCode || '').trim().toUpperCase();
  if (!schoolCode) {
    throw new Error('Set a school code on the LMS school before configuring Abacus');
  }

  // Include deactivated rows. Removing Abacus sets isActive false but keeps
  // schoolCode, and the unique index still rejects a second insert.
  let school =
    (await AbacusSchool.findOne({ lmsAdminId: admin._id })) ||
    (await AbacusSchool.findOne({ schoolCode }));

  if (school) {
    school.lmsAdminId = admin._id;
    school.name = String(admin.schoolName || school.name || 'School').trim();
    school.schoolCode = schoolCode;
    school.category = catCheck.category;
    school.level = catCheck.level;
    school.isActive = true;
    await school.save();
    return getSchoolById(school._id);
  }

  try {
    const created = await AbacusSchool.create({
      name: String(admin.schoolName || 'School').trim(),
      schoolCode,
      category: catCheck.category,
      level: catCheck.level,
      lmsAdminId: admin._id,
      isActive: true,
    });
    return getSchoolById(created._id);
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const existing = await AbacusSchool.findOne({ schoolCode });
    if (!existing) throw err;
    existing.lmsAdminId = admin._id;
    existing.name = String(admin.schoolName || existing.name || 'School').trim();
    existing.category = catCheck.category;
    existing.level = catCheck.level;
    existing.isActive = true;
    await existing.save();
    return getSchoolById(existing._id);
  }
}

async function resolveSchoolTeacherIdentity(school, body) {
  const loginRaw = String(body.username || body.email || '').trim();
  if (loginRaw) {
    const identity = normalizeAbacusIdentityFields(loginRaw, body.username || loginRaw);
    if (!isValidAbacusLogin(identity.email)) throw new Error('Invalid username format');
    await assertAbacusLoginAvailable(identity.email);
    return identity;
  }

  const username = await allocateTeacherUsername(school);
  const email = usernameToEmail(username);
  return { username, email };
}

export async function previewLoginUsername({ name, schoolCode, role }) {
  const stub = {
    name: String(name || '').trim(),
    schoolCode: String(schoolCode || '').trim().toUpperCase(),
  };
  if (!stub.name) throw new Error('School name is required');
  if (!stub.schoolCode) throw new Error('School code is required');
  const kind = String(role || '').trim().toLowerCase();
  if (kind === 'teacher') return previewTeacherUsername(stub);
  if (kind === 'student') return previewStudentUsername(stub);
  throw new Error('role must be student or teacher');
}

export async function createSchool(body) {
  const name = String(body.name || body.schoolName || '').trim();
  if (!name) throw new Error('School name is required');

  const schoolCode = String(body.schoolCode || '').trim().toUpperCase();
  if (!schoolCode) throw new Error('School code is required');

  const password = String(body.password || '').trim();
  if (!password || password.length < 6) {
    throw new Error('Password is required (min 6 characters)');
  }

  const categories = await getCatalogCategories();
  const catCheck = validateCategoryLevel(
    categories,
    String(body.category || '').trim(),
    String(body.level || '').trim(),
  );
  if (!catCheck.ok) throw new Error(catCheck.message);

  const existing = await AbacusSchool.findOne({ schoolCode });
  if (existing) throw new Error('School code already exists');

  const school = await AbacusSchool.create({
    name,
    schoolCode,
    category: catCheck.category,
    level: catCheck.level,
    contactPerson: String(body.contactPerson || '').trim(),
    phone: String(body.phone || '').trim(),
    place: String(body.place || '').trim(),
    pin: String(body.pin || '').trim(),
    notes: String(body.notes || '').trim(),
    schoolDetails: body.schoolDetails || {},
    isActive: true,
  });

  let teacherIdentity;
  let createdTeacherId = null;
  try {
    teacherIdentity = await resolveSchoolTeacherIdentity(school, body);
    const hash = await bcrypt.hash(password, 12);
    const teacher = await AbacusTeacher.create({
      fullName: name,
      username: teacherIdentity.username,
      email: teacherIdentity.email,
      password: hash,
      phone: '',
      category: catCheck.category,
      level: catCheck.level,
      schoolId: school._id,
      isSchoolLogin: true,
      isActive: true,
    });
    createdTeacherId = teacher._id;
  } catch (err) {
    await AbacusSchool.findByIdAndDelete(school._id);
    if (createdTeacherId) await AbacusTeacher.findByIdAndDelete(createdTeacherId);
    throw err;
  }

  return {
    ...formatSchool(school.toObject()),
    stats: { teachers: 1, students: 0 },
    teacherLogin: {
      username: emailToUsername(teacherIdentity.email) || teacherIdentity.username,
      email: teacherIdentity.email,
    },
  };
}

export async function updateSchool(id, body) {
  const school = await AbacusSchool.findById(id);
  if (!school) throw new Error('School not found');

  if (body.name !== undefined) school.name = String(body.name).trim();
  if (body.contactPerson !== undefined) school.contactPerson = String(body.contactPerson).trim();
  if (body.phone !== undefined) school.phone = String(body.phone).trim();
  if (body.place !== undefined) school.place = String(body.place).trim();
  if (body.pin !== undefined) school.pin = String(body.pin).trim();
  if (body.notes !== undefined) school.notes = String(body.notes).trim();
  if (body.category !== undefined) school.category = String(body.category).trim();
  if (body.level !== undefined) school.level = String(body.level).trim();
  if (body.schoolDetails !== undefined) {
    school.schoolDetails = { ...(school.schoolDetails?.toObject?.() || school.schoolDetails || {}), ...body.schoolDetails };
  }
  await school.save();
  return formatSchool(school.toObject());
}

export async function deleteSchool(id) {
  const school = await AbacusSchool.findById(id);
  if (!school) throw new Error('School not found');
  school.isActive = false;
  await school.save();

  const teachers = await AbacusTeacher.find({ schoolId: id, isActive: { $ne: false } });
  for (const teacher of teachers) {
    teacher.isActive = false;
    releaseAbacusLoginIdentity(teacher);
    await teacher.save();
  }

  const students = await AbacusStudent.find({ schoolId: id, isActive: { $ne: false } });
  for (const student of students) {
    student.isActive = false;
    releaseAbacusLoginIdentity(student);
    await student.save();
  }

  return { success: true };
}

/** Turn off Abacus portal for a school: deactivate portal school + all teacher/student profiles. */
export async function revokeAbacusPortalForLmsAdmin(lmsAdminId) {
  const adminId = String(lmsAdminId || '').trim();
  if (!adminId) return { success: true, revoked: false };

  const school = await getSchoolByLmsAdminId(adminId);
  if (school?.id) {
    await deleteSchool(school.id);
  }

  const User = (await import('../models/User.js')).default;
  const { ABACUS_PRODUCT_CODE } = await import('./userProductAccessService.js');
  await User.updateMany(
    {
      role: 'student',
      assignedAdmin: adminId,
      licensedProductCode: ABACUS_PRODUCT_CODE,
    },
    { $unset: { licensedProductCode: '' } },
  );

  return { success: true, revoked: Boolean(school?.id) };
}

async function assertSchoolExists(schoolId) {
  const school = await AbacusSchool.findById(schoolId);
  if (!school || school.isActive === false) throw new Error('School not found');
  return school;
}

async function validatePersonFields(body, categories, { requirePassword = true, isUpdate = false } = {}) {
  const fullName = String(body.fullName || body.name || '').trim();
  const password = String(body.password || '').trim();
  const category = String(body.category || '').trim();
  const level = String(body.level || '').trim();

  if (!fullName) throw new Error('Name is required');

  let email = '';
  if (isUpdate) {
    const rawLogin = String(body.email || body.username || '').trim();
    if (rawLogin) {
      email = normalizeAbacusLogin(rawLogin);
      if (!isValidAbacusLogin(email)) {
        throw new Error('Invalid username format');
      }
    }
  } else {
    const rawEmail = String(body.email || body.username || '').trim();
    if (rawEmail) {
      email = normalizeAbacusLogin(rawEmail);
      if (!isValidAbacusLogin(email)) {
        throw new Error('Invalid username format');
      }
    }
  }

  if (requirePassword) {
    if (!password || password.length < 6) throw new Error('Password is required (min 6 characters)');
  } else if (password && password.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }

  const catCheck = validateCategoryLevel(categories, category, level);
  if (!catCheck.ok) throw new Error(catCheck.message);

  const phoneRaw = String(body.phone || '').trim();
  let phone = '';
  if (phoneRaw) {
    const digits = phoneRaw.replace(/\D/g, '');
    const normalized =
      digits.length === 12 && digits.startsWith('91')
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith('0')
          ? digits.slice(1)
          : digits;
    if (normalized.length !== 10) {
      throw new Error('Phone must be exactly 10 digits');
    }
    phone = normalized;
  }

  return {
    fullName,
    email,
    password,
    category: catCheck.category,
    level: catCheck.level,
    phone,
    className: String(body.className || body.class || '').trim(),
  };
}

export async function suggestNextUsername(schoolId, role) {
  const school = await assertSchoolExists(schoolId);
  if (role === 'teacher') return previewTeacherUsername(school);
  if (role === 'student') return previewStudentUsername(school);
  throw new Error('role must be student or teacher');
}

export async function listTeachers(schoolId) {
  await assertSchoolExists(schoolId);
  const rows = await AbacusTeacher.find({ schoolId, isActive: { $ne: false } })
    .sort({ fullName: 1 })
    .lean();
  return rows.map(formatTeacher);
}

async function resolveNewTeacherIdentity(school, fields, body) {
  if (fields.email) {
    return normalizeAbacusIdentityFields(fields.email, body.username || body.email || fields.email);
  }
  const username = await allocateTeacherUsername(school);
  return { username, email: usernameToEmail(username) };
}

async function resolveNewStudentIdentity(school, fields, body) {
  if (fields.email) {
    return normalizeAbacusIdentityFields(fields.email, body.username || body.email || fields.email);
  }
  const username = await allocateStudentUsername(school);
  return { username, email: usernameToEmail(username) };
}

export async function createTeacher(schoolId, body) {
  const school = await assertSchoolExists(schoolId);
  const categories = await getCatalogCategories();
  const fields = await validatePersonFields(body, categories);

  const { username, email } = await resolveNewTeacherIdentity(school, fields, body);

  await assertAbacusLoginAvailable(email);

  const hash = await bcrypt.hash(fields.password, 12);
  const teacher = await AbacusTeacher.create({
    fullName: fields.fullName,
    username,
    email,
    password: hash,
    phone: fields.phone,
    category: fields.category,
    level: fields.level,
    schoolId: school._id,
    isActive: true,
  });
  return formatTeacher(teacher.toObject());
}

export async function updateTeacher(id, body) {
  const teacher = await AbacusTeacher.findById(id);
  if (!teacher || teacher.isActive === false) throw new Error('Teacher not found');

  const categories = await getCatalogCategories();
  const fields = await validatePersonFields(body, categories, { requirePassword: false, isUpdate: true });

    if (fields.email && normalizeAbacusLogin(fields.email) !== normalizeAbacusLogin(teacher.email)) {
      const identity = normalizeAbacusIdentityFields(fields.email, fields.email);
      await assertAbacusLoginAvailable(identity.email, { excludeTeacherId: id });
      teacher.email = identity.email;
      teacher.username = identity.username;
    }

  teacher.fullName = fields.fullName;
  teacher.phone = fields.phone;
  teacher.category = fields.category;
  teacher.level = fields.level;
  if (fields.password) {
    teacher.password = await bcrypt.hash(fields.password, 12);
  }
  await teacher.save();
  return formatTeacher(teacher.toObject());
}

export async function deleteTeacher(id) {
  const teacher = await AbacusTeacher.findById(id);
  if (!teacher) throw new Error('Teacher not found');
  teacher.isActive = false;
  releaseAbacusLoginIdentity(teacher);
  await teacher.save();
  return { success: true };
}

export async function listStudents(schoolId) {
  await assertSchoolExists(schoolId);
  const rows = await AbacusStudent.find({ schoolId, isActive: { $ne: false } })
    .sort({ fullName: 1 })
    .lean();
  const teacherIds = [...new Set(rows.map((r) => r.teacherId?.toString()).filter(Boolean))];
  const teachers = teacherIds.length
    ? await AbacusTeacher.find({ _id: { $in: teacherIds } }).select('fullName').lean()
    : [];
  const teacherMap = Object.fromEntries(teachers.map((t) => [t._id.toString(), t]));
  return rows.map((row) => formatStudent(row, teacherMap));
}

export async function createStudent(schoolId, body) {
  const school = await assertSchoolExists(schoolId);
  const categories = await getCatalogCategories();
  const fields = await validatePersonFields(body, categories);

  const { username, email } = await resolveNewStudentIdentity(school, fields, body);

  await assertAbacusLoginAvailable(email);

  const hash = await bcrypt.hash(fields.password, 12);
  const student = await AbacusStudent.create({
    fullName: fields.fullName,
    username,
    email,
    password: hash,
    className: fields.className,
    category: fields.category,
    level: fields.level,
    schoolId: school._id,
    isActive: true,
  });
  return formatStudent(student.toObject());
}

export async function updateStudent(id, body) {
  const student = await AbacusStudent.findById(id);
  if (!student || student.isActive === false) throw new Error('Student not found');

  const categories = await getCatalogCategories();
  const fields = await validatePersonFields(body, categories, { requirePassword: false, isUpdate: true });

  if (fields.email && normalizeAbacusLogin(fields.email) !== normalizeAbacusLogin(student.email)) {
    const identity = normalizeAbacusIdentityFields(fields.email, fields.email);
    await assertAbacusLoginAvailable(identity.email, { excludeStudentId: id });
    student.email = identity.email;
    student.username = identity.username;
  }

  const categoryOrLevelChanged =
    fields.category !== student.category || fields.level !== student.level;

  student.fullName = fields.fullName;
  student.className = fields.className;
  student.category = fields.category;
  student.level = fields.level;
  if (fields.password) {
    student.password = await bcrypt.hash(fields.password, 12);
  }

  if (categoryOrLevelChanged && student.teacherId) {
    const assignedTeacher = await AbacusTeacher.findById(student.teacherId).lean();
    const categories = await getCatalogCategories();
    if (
      !assignedTeacher
      || !isWithinRankCeiling(
        fields.category,
        fields.level,
        assignedTeacher.category,
        assignedTeacher.level,
        categories,
      )
    ) {
      student.teacherId = null;
    }
  }

  await student.save();

  let teacherMap = {};
  if (student.teacherId) {
    const assignedTeacher = await AbacusTeacher.findById(student.teacherId).select('fullName').lean();
    if (assignedTeacher) {
      teacherMap = { [assignedTeacher._id.toString()]: assignedTeacher };
    }
  }
  return formatStudent(student.toObject(), teacherMap);
}

export async function deleteStudent(id) {
  const student = await AbacusStudent.findById(id);
  if (!student) throw new Error('Student not found');
  student.isActive = false;
  releaseAbacusLoginIdentity(student);
  await student.save();
  return { success: true };
}

/** Students in school for teacher assign UI (eligible + above-ceiling, with flags). */
export async function listStudentCandidatesForTeacher(teacher) {
  const categories = await getCatalogCategories();
  const rows = await AbacusStudent.find({
    schoolId: teacher.schoolId,
    isActive: { $ne: false },
  })
    .select('fullName email username className category level teacherId')
    .sort({ fullName: 1 })
    .lean();

  return rows.map((s) => {
    const eligible = isWithinRankCeiling(
      s.category,
      s.level,
      teacher.category,
      teacher.level,
      categories,
    );
    return {
      ...s,
      eligible,
      ineligibleReason: eligible
        ? ''
        : `Above teacher ceiling (${teacher.category} · ${teacher.level})`,
    };
  });
}

/** True only for the dedicated school portal login (explicit flag on the teacher row). */
export async function resolveIsSchoolLoginTeacher(teacher) {
  if (!teacher) return false;
  return teacher.isSchoolLogin === true;
}

/** All active teachers in the school (school login teacher only). */
export async function listTeachersForPortal(teacher) {
  const isSchoolLogin = await resolveIsSchoolLoginTeacher(teacher);
  if (!isSchoolLogin) return [];
  return AbacusTeacher.find({
    schoolId: teacher.schoolId,
    isActive: { $ne: false },
  })
    .select('fullName email username category level')
    .sort({ fullName: 1 })
    .lean();
}

/** Students visible in teacher portal — school login sees entire school roster. */
export async function listStudentsForPortal(teacher) {
  const isSchoolLogin = await resolveIsSchoolLoginTeacher(teacher);
  if (isSchoolLogin) {
    return AbacusStudent.find({
      schoolId: teacher.schoolId,
      isActive: { $ne: false },
    })
      .select('fullName email username className category level teacherId')
      .sort({ fullName: 1 })
      .lean();
  }
  // Regular teachers: only explicitly assigned students (full roster of their class).
  return listAssignedStudentsForTeacher(teacher);
}

/** Explicitly assigned students only (what the teacher “owns”). */
export async function listAssignedStudentsForTeacher(teacher) {
  return AbacusStudent.find({
    schoolId: teacher.schoolId,
    isActive: { $ne: false },
    teacherId: teacher._id,
  })
    .select('fullName email username className category level teacherId')
    .sort({ fullName: 1 })
    .lean();
}

/** Students visible to a teacher for tools that still include unassigned-in-ceiling. */
export async function listStudentsForTeacher(teacher) {
  const categories = await getCatalogCategories();
  const teacherOid = teacher._id;
  const select = 'fullName email username className category level teacherId';

  const [assigned, unassigned] = await Promise.all([
    AbacusStudent.find({
      schoolId: teacher.schoolId,
      isActive: { $ne: false },
      teacherId: teacherOid,
    })
      .select(select)
      .sort({ fullName: 1 })
      .lean(),
    AbacusStudent.find({
      schoolId: teacher.schoolId,
      isActive: { $ne: false },
      $or: [{ teacherId: null }, { teacherId: { $exists: false } }],
    })
      .select(select)
      .sort({ fullName: 1 })
      .lean(),
  ]);

  const unassignedInCeiling = unassigned.filter((s) =>
    isWithinRankCeiling(s.category, s.level, teacher.category, teacher.level, categories),
  );

  const seen = new Set();
  const out = [];
  for (const row of [...assigned, ...unassignedInCeiling]) {
    const id = row._id.toString();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(row);
  }
  return out;
}

/**
 * Practice result summaries keyed by student id for teacher roster views.
 * @param {Array<{ _id: any, email?: string }>} students
 */
export async function summarizeStudentPracticeResults(students = []) {
  const list = Array.isArray(students) ? students : [];
  if (!list.length) return {};

  const idSet = new Set(list.map((s) => String(s._id)));
  const emailKeys = new Set();
  const emailToIds = new Map();

  for (const s of list) {
    const id = String(s._id);
    const login = normalizeAbacusLogin(s.email);
    const legacy = login ? `${login}@abacus.com` : '';
    for (const key of [login, legacy, String(s.email || '').toLowerCase()].filter(Boolean)) {
      emailKeys.add(key);
      if (!emailToIds.has(key)) emailToIds.set(key, new Set());
      emailToIds.get(key).add(id);
    }
  }

  const rows = await AbacusPracticeResult.find({
    userRole: 'student',
    $or: [
      { userId: { $in: [...idSet] } },
      { email: { $in: [...emailKeys] } },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(2000)
    .lean();

  const byStudent = Object.fromEntries(
    [...idSet].map((id) => [
      id,
      {
        totalAttempts: 0,
        assessments: 0,
        avgScore: 0,
        latestScore: null,
        latestTotal: null,
        latestMode: null,
        latestAt: null,
        results: [],
      },
    ]),
  );

  const scoreSums = Object.fromEntries([...idSet].map((id) => [id, { sum: 0, n: 0 }]));

  for (const r of rows) {
    const byUserId = r.userId ? String(r.userId) : '';
    let studentIds = [];
    if (byUserId && idSet.has(byUserId)) {
      studentIds = [byUserId];
    } else {
      const email = String(r.email || '').toLowerCase();
      studentIds = [...(emailToIds.get(email) || [])];
    }
    for (const sid of studentIds) {
      const bucket = byStudent[sid];
      if (!bucket) continue;
      bucket.totalAttempts += 1;
      if (String(r.mode || '').toLowerCase() === 'assessment') bucket.assessments += 1;
      const total = Number(r.total) || 0;
      const score = Number(r.score) || 0;
      if (total > 0) {
        scoreSums[sid].sum += (score / total) * 100;
        scoreSums[sid].n += 1;
      }
      const entry = {
        id: r._id.toString(),
        mode: r.mode,
        category: r.category,
        level_name: r.levelName,
        level_rank: r.levelRank,
        score,
        total,
        time_taken: r.timeTaken,
        created_at: r.createdAt,
      };
      if (bucket.results.length < 20) bucket.results.push(entry);
      if (!bucket.latestAt) {
        bucket.latestScore = score;
        bucket.latestTotal = total;
        bucket.latestMode = r.mode;
        bucket.latestAt = r.createdAt;
      }
    }
  }

  for (const sid of idSet) {
    const { sum, n } = scoreSums[sid];
    byStudent[sid].avgScore = n ? Math.round(sum / n) : 0;
  }

  return byStudent;
}

export async function getPortalAccessMeta(category, level) {
  const categories = await getCatalogCategories();
  const userRank = getGlobalRank(category, level, categories) || 1;
  return {
    userRank,
    accessSummary: formatAllowedAccessSummary(userRank, categories),
  };
}

export async function assignStudentsToTeacher(teacherId, studentIds = []) {
  const teacher = await AbacusTeacher.findById(teacherId);
  if (!teacher || teacher.isActive === false) throw new Error('Teacher not found');

  const ids = Array.from(new Set((studentIds || []).map(String).filter(Boolean)));
  const students = ids.length
    ? await AbacusStudent.find({ _id: { $in: ids }, schoolId: teacher.schoolId, isActive: { $ne: false } })
    : [];

  if (ids.length && students.length !== ids.length) {
    throw new Error('One or more students were not found in this school');
  }

  const categories = await getCatalogCategories();
  for (const s of students) {
    if (!isWithinRankCeiling(s.category, s.level, teacher.category, teacher.level, categories)) {
      throw new Error(
        `Student "${s.fullName}" (${s.category} ${s.level}) is above teacher level (${teacher.category} ${teacher.level})`,
      );
    }
  }

  await AbacusStudent.updateMany(
    { teacherId: teacher._id, schoolId: teacher.schoolId },
    { $set: { teacherId: null } },
  );

  if (students.length) {
    await AbacusStudent.updateMany(
      { _id: { $in: students.map((s) => s._id) } },
      { $set: { teacherId: teacher._id } },
    );
  }

  const rows = await listStudentsForTeacher(teacher);
  return rows.map(formatStudent);
}

/**
 * Create or update Abacus portal record for an LMS teacher/student when the school has ABACUS.
 */
/**
 * Update (or create when password provided) Abacus access for an existing LMS teacher/student.
 */
async function loadLmsPersonCredentials(lmsAdminId, role, username, lmsUserId) {
  const User = (await import('../models/User.js')).default;
  const Teacher = (await import('../models/Teacher.js')).default;
  const passwordSelect = 'password username fullName phone';

  if (lmsUserId) {
    if (role === 'teacher') {
      return Teacher.findOne({ _id: lmsUserId, adminId: lmsAdminId })
        .select(`${passwordSelect}`)
        .lean();
    }
    return User.findOne({ _id: lmsUserId, assignedAdmin: lmsAdminId, role: 'student' })
      .select(`${passwordSelect} classNumber`)
      .lean();
  }

  const login = normalizeAbacusLogin(username);
  if (!login) return null;
  const escaped = login.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const usernameMatch = { $regex: new RegExp(`^${escaped}$`, 'i') };
  if (role === 'teacher') {
    return Teacher.findOne({
      adminId: lmsAdminId,
      isActive: { $ne: false },
      username: usernameMatch,
    })
      .select(`${passwordSelect}`)
      .lean();
  }
  return User.findOne({
    assignedAdmin: lmsAdminId,
    role: 'student',
    isActive: { $ne: false },
    username: usernameMatch,
  })
    .select(`${passwordSelect} classNumber`)
    .lean();
}

/** Deactivate Abacus portal access for an LMS teacher/student (per-person toggle off). */
export async function revokeLmsPersonAbacusAccess(lmsAdminId, role, username) {
  const login = String(username || '').trim();
  if (!login) return null;

  const { findAbacusByLmsUsername, findAbacusInSchool } = await import(
    './abacusPortalIdentityService.js'
  );
  let linked = await findAbacusByLmsUsername(login);
  if (!linked || linked.role !== role) {
    const abacusSchool = await getSchoolByLmsAdminId(lmsAdminId);
    const inSchool = await findAbacusInSchool(abacusSchool?.id, login, role);
    if (inSchool) linked = { role, doc: inSchool };
  }
  if (!linked || linked.role !== role) return null;

  const Model = role === 'teacher' ? AbacusTeacher : AbacusStudent;
  const doc = await Model.findById(linked.doc._id);
  if (!doc || doc.isActive === false) return null;
  doc.isActive = false;
  releaseAbacusLoginIdentity(doc);
  await doc.save();
  return { success: true };
}

export async function patchLmsPersonAbacusAccess(lmsAdminId, role, body) {
  const User = (await import('../models/User.js')).default;
  const admin = await User.findById(lmsAdminId)
    .select('productCodes schoolCode schoolName role isActive')
    .lean();
  if (!admin || admin.role !== 'admin' || admin.isActive === false) {
    throw new Error('School admin not found');
  }

  // Both branches below used to `return null` — a silent no-op. Neither
  // caller (adminController.js updateTeacher/updateStudent) checks this
  // function's return value, so the request still finished with a "success"
  // response while Abacus access was never actually granted. Throwing here
  // routes the failure through the callers' existing try/catch (which
  // already maps a thrown Error to a 400 with the message), so the admin
  // sees why instead of a false "Teacher/Student updated successfully."
  const productCodes = (admin.productCodes || []).map((c) => String(c || '').trim().toUpperCase());
  if (!productCodes.some((c) => /ABACUS/.test(c))) {
    throw new Error(
      'This school does not have Abacus licensed yet — add the Abacus product to the school before enabling it for individual logins.',
    );
  }

  const category = String(body.category || '').trim();
  const level = String(body.level || '').trim();
  if (!category || !level) {
    throw new Error('Abacus category and level are required when Abacus access is enabled');
  }

  const categories = await getCatalogCategories();
  const catCheck = validateCategoryLevel(categories, category, level);
  if (!catCheck.ok) throw new Error(catCheck.message);

  const username = String(body.username || '').trim();
  if (!username) throw new Error('Username is required for Abacus sync');

  const { findAbacusByLmsUsername, findAbacusInSchool } = await import(
    './abacusPortalIdentityService.js'
  );
  let linked = await findAbacusByLmsUsername(username);
  if (!linked || linked.role !== role) {
    const abacusSchool = await getSchoolByLmsAdminId(lmsAdminId);
    const inSchool = await findAbacusInSchool(abacusSchool?.id, username, role);
    if (inSchool) linked = { role, doc: inSchool };
  }

  if (linked && linked.role === role) {
    const Model = role === 'teacher' ? AbacusTeacher : AbacusStudent;
    const doc = await Model.findById(linked.doc._id);
    if (!doc || doc.isActive === false) throw new Error('Abacus record not found');
    if (body.fullName) doc.fullName = String(body.fullName).trim();
    doc.category = catCheck.category;
    doc.level = catCheck.level;
    if (body.phone !== undefined) doc.phone = String(body.phone || '').trim();
    if (role === 'student' && body.className !== undefined) {
      doc.className = String(body.className || '').trim();
    }
    const pwd = String(body.password || '').trim();
    if (pwd.length >= 6) {
      doc.password = await bcrypt.hash(pwd, 12);
    }
    await doc.save();
    return role === 'teacher' ? formatTeacher(doc.toObject()) : formatStudent(doc.toObject());
  }

  const pwd = String(body.password || '').trim();
  if (pwd.length >= 6) {
    return syncLmsPersonToAbacus(lmsAdminId, role, {
      fullName: body.fullName,
      username,
      password: pwd,
      phone: body.phone,
      category,
      level,
      className: body.className,
    });
  }

  const lmsPerson = await loadLmsPersonCredentials(
    lmsAdminId,
    role,
    username,
    body.lmsUserId,
  );
  if (lmsPerson?.password) {
    return syncLmsPersonToAbacus(lmsAdminId, role, {
      fullName: body.fullName || lmsPerson.fullName,
      username: lmsPerson.username || username,
      passwordHash: lmsPerson.password,
      phone: body.phone ?? lmsPerson.phone,
      category,
      level,
      className: body.className ?? lmsPerson.classNumber,
    });
  }

  throw new Error(
    'No Abacus profile for this user yet. Enter a new password (min 6 characters) to create Abacus access.',
  );
}

export async function syncLmsPersonToAbacus(lmsAdminId, role, body) {
  const User = (await import('../models/User.js')).default;
  const admin = await User.findById(lmsAdminId)
    .select('productCodes schoolCode schoolName role isActive')
    .lean();
  if (!admin || admin.role !== 'admin' || admin.isActive === false) {
    throw new Error('School admin not found');
  }

  const productCodes = (admin.productCodes || []).map((c) => String(c || '').trim().toUpperCase());
  if (!productCodes.some((c) => /ABACUS/.test(c))) {
    return null;
  }

  const category = String(body.category || '').trim();
  const level = String(body.level || '').trim();
  if (!category || !level) {
    throw new Error('Abacus category and level are required for this school');
  }

  const categories = await getCatalogCategories();
  const catCheck = validateCategoryLevel(categories, category, level);
  if (!catCheck.ok) throw new Error(catCheck.message);

  let abacusSchool = await getSchoolByLmsAdminId(lmsAdminId);
  if (!abacusSchool) {
    abacusSchool = await upsertSchoolForLmsAdmin(lmsAdminId, {
      category: catCheck.category,
      level: catCheck.level,
    });
  }

  const fullName = String(body.fullName || '').trim();
  const username = String(body.username || '').trim();
  const password = String(body.password || '').trim();
  const passwordHash = body.passwordHash;
  const phone = String(body.phone || '').trim();
  const className = String(body.className || '').trim();

  if (!fullName || !username) {
    throw new Error('Name and username are required for Abacus sync');
  }

  let hash;
  if (passwordHash) {
    hash = passwordHash;
  } else if (password && password.length >= 6) {
    hash = await bcrypt.hash(password, 12);
  } else {
    throw new Error('Password is required for Abacus sync (min 6 characters)');
  }

  const bareLogin = normalizeAbacusLogin(username);
  if (!bareLogin) throw new Error('Username is required for Abacus sync');

  const Model = role === 'teacher' ? AbacusTeacher : AbacusStudent;
  const existing = await Model.findOne(abacusLoginLookupFilter(bareLogin)).lean();

  const schoolObjectId = abacusSchool.id;

  if (existing) {
    if (existing.isActive === false) {
      const doc = await Model.findById(existing._id);
      doc.isActive = true;
      doc.fullName = fullName;
      doc.username = username;
      doc.email = bareLogin;
      doc.password = hash;
      doc.phone = phone;
      doc.category = catCheck.category;
      doc.level = catCheck.level;
      doc.schoolId = schoolObjectId;
      if (role === 'student') doc.className = className;
      await doc.save();
      return role === 'teacher' ? formatTeacher(doc.toObject()) : formatStudent(doc.toObject());
    }
    if (String(existing.schoolId) !== String(schoolObjectId)) {
      throw new Error('This username is already linked to another Abacus school');
    }
    const doc = await Model.findById(existing._id);
    doc.fullName = fullName;
    doc.category = catCheck.category;
    doc.level = catCheck.level;
    doc.password = hash;
    doc.phone = phone;
    if (role === 'student') doc.className = className;
    await doc.save();
    return role === 'teacher' ? formatTeacher(doc.toObject()) : formatStudent(doc.toObject());
  }

  await assertAbacusLoginAvailable(bareLogin);

  const payload = {
    fullName,
    username,
    email: bareLogin,
    password: hash,
    phone,
    category: catCheck.category,
    level: catCheck.level,
    schoolId: schoolObjectId,
    isActive: true,
  };
  if (role === 'student') payload.className = className;

  const created = await Model.create(payload);
  return role === 'teacher' ? formatTeacher(created.toObject()) : formatStudent(created.toObject());
}

export { formatTeacher, formatStudent };
