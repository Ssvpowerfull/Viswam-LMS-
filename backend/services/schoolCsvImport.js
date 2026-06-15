import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import School from '../models/School.js';
import { spreadsheetBufferToCsv } from '../utils/spreadsheet-to-csv.js';
import { normalizeProductCode } from '../constants/products.js';
import {
  buildSchoolFieldsFromBody,
  assertSchoolCodeAvailable,
  applySchoolToAdminUser,
  isValidOptionalPhoneTenDigits,
} from './schoolService.js';
import { parseCSVLine, normalizeCsvHeader } from './teacherCsvImport.js';
import {
  buildAccountLookupFilter,
  isValidUsername,
  normalizeLoginId,
  normalizeOptionalContactEmail,
  isValidOptionalContactEmail,
  ensureUserOptionalEmailIndex,
} from '../utils/loginIdentity.js';

export const SCHOOL_CSV_HEADERS = [
  'admin_name',
  'username',
  'password',
  'school_name',
  'school_code',
  'city',
  'district',
  'state',
  'product_code',
  'classes_from',
  'classes_to',
  'max_students',
  'contact_email',
  'contact_person',
  'phone',
  'secondary_contact_person',
  'secondary_contact_phone',
  'door_no',
  'street',
  'area',
  'pin',
  'medium',
  'school_type',
  'total_strength',
].join(',');

export const SCHOOL_CSV_EXAMPLE_ROW =
  'John Doe,john_doe,Secret@123,Green Valley School,GREEN_VALLEY,Hyderabad,Rangareddy,Telangana,ASLI_EXCLUSIVE,1,10,40,john@school.in,John Doe,9876543210,,,12,Main Road,Banjara Hills,500034,English,Private,400';

export function buildSchoolCsvTemplateContent() {
  return `${SCHOOL_CSV_HEADERS}\n${SCHOOL_CSV_EXAMPLE_ROW}\n`;
}

const HEADER_ALIASES = {
  name: 'admin_name',
  adminname: 'admin_name',
  fullname: 'admin_name',
  schoolname: 'school_name',
  schoolcode: 'school_code',
  productcode: 'product_code',
  products: 'product_code',
  classesfrom: 'classes_from',
  classesto: 'classes_to',
  maxstudents: 'max_students',
  maxstrength: 'max_students',
  max_strength: 'max_students',
  email: 'contact_email',
  contactemail: 'contact_email',
  contactperson: 'contact_person',
  secondarycontactperson: 'secondary_contact_person',
  secondarycontactphone: 'secondary_contact_phone',
  doorno: 'door_no',
  schooltype: 'school_type',
  totalstrength: 'total_strength',
};

function normalizeSchoolCsvHeader(raw) {
  const base = normalizeCsvHeader(raw);
  return HEADER_ALIASES[base] || base;
}

function splitProductCodes(raw) {
  return String(raw || '')
    .split(/[,;|]/)
    .map((part) => normalizeProductCode(part))
    .filter(Boolean);
}

function rowToCreateBody(row) {
  const adminName = String(row.admin_name || row.name || '').trim();
  const classesFrom = String(row.classes_from || '1').trim();
  const classesTo = String(row.classes_to || '12').trim();
  const maxStudents = String(row.max_students || row.max_strength || '30').trim();
  const productCodes = splitProductCodes(row.product_code);

  const productAssignments = productCodes.map((productCode) => ({
    productCode,
    classesFrom,
    classesTo,
    maxStrength: maxStudents,
  }));

  return {
    name: adminName,
    username: row.username,
    password: row.password,
    email: row.contact_email || '',
    schoolName: row.school_name,
    schoolCode: row.school_code,
    contactPerson: row.contact_person || '',
    phone: row.phone || '',
    secondaryContactPerson: row.secondary_contact_person || '',
    secondaryContactPhone: row.secondary_contact_phone || '',
    pin: row.pin || '',
    permissions: row.permissions
      ? String(row.permissions)
          .split(/[|;]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    schoolDetails: {
      doorNo: row.door_no || '',
      street: row.street || '',
      area: row.area || '',
      city: row.city,
      district: row.district,
      state: row.state,
      medium: row.medium || '',
      classesFrom,
      classesTo,
      totalStrength: row.total_strength || maxStudents,
      schoolType: row.school_type || '',
    },
    productAssignments,
  };
}

function validateCreateBody(body) {
  const username = normalizeLoginId(body.username);
  if (!body.name?.trim()) return 'Admin name is required';
  if (!username) return 'Username is required';
  if (!isValidUsername(username)) {
    return 'Username must be 3–40 characters (letters, numbers, . _ -)';
  }
  if (!isValidOptionalContactEmail(body.email)) {
    return 'Contact email is invalid when provided';
  }
  const plainPassword = String(body.password || '').trim();
  if (!plainPassword || plainPassword.length < 6) {
    return 'Password is required and must be at least 6 characters';
  }
  if (!body.schoolName?.trim()) return 'School name is required';
  if (!body.schoolDetails?.city?.trim()) return 'City is required';
  if (!body.schoolDetails?.district?.trim()) return 'District is required';
  if (!body.schoolDetails?.state?.trim()) return 'State is required';
  if (!body.productAssignments?.length) {
    return 'At least one product_code is required';
  }
  for (const row of body.productAssignments) {
    if (!row.classesFrom || !row.classesTo) {
      return 'classes_from and classes_to are required for each product';
    }
    if (!row.maxStrength || Number(row.maxStrength) <= 0) {
      return 'max_students must be a positive number';
    }
  }
  if (
    !isValidOptionalPhoneTenDigits(body.phone) ||
    !isValidOptionalPhoneTenDigits(body.secondaryContactPhone)
  ) {
    return 'Phone numbers must be exactly 10 digits, or left empty';
  }
  return null;
}

async function createSchoolFromBody(body, actorUser) {
  await ensureUserOptionalEmailIndex(User);

  const username = normalizeLoginId(body.username);
  const contactEmail = normalizeOptionalContactEmail(body.email);
  const plainPassword = String(body.password || '').trim();

  const schoolFields = buildSchoolFieldsFromBody(body);
  if (!schoolFields.name) {
    throw new Error('School name is required');
  }
  if (!schoolFields.productAssignments?.length || !schoolFields.productCodes?.length) {
    throw new Error(
      'Add at least one book product with class range and max students for this school',
    );
  }
  if (
    !schoolFields.schoolDetails.city ||
    !schoolFields.schoolDetails.district ||
    !schoolFields.schoolDetails.state
  ) {
    throw new Error('City, district, and state are required');
  }

  schoolFields.schoolCode = await assertSchoolCodeAvailable(body.schoolCode);

  const lookup = buildAccountLookupFilter(username);
  const existingAdmin = lookup ? await User.findOne(lookup) : null;
  if (existingAdmin) {
    if (!existingAdmin.isActive || existingAdmin.role !== 'admin') {
      await User.deleteOne({ _id: existingAdmin._id });
    } else {
      throw new Error(`Admin with username "${username}" already exists`);
    }
  }

  const hashedPassword = await bcrypt.hash(plainPassword, 10);
  let school = null;
  let newAdmin = null;

  try {
    school = await School.create({
      ...schoolFields,
      contactPerson: schoolFields.contactPerson || body.name.trim(),
      isActive: true,
      createdBySuperAdminId:
        actorUser?.userId && String(actorUser.userId) !== 'super-admin-001'
          ? actorUser.userId
          : actorUser?.id && String(actorUser.id) !== 'super-admin-001'
            ? actorUser.id
            : undefined,
      createdBySuperAdminUsername: String(actorUser?.username || 'Super Admin').slice(0, 120),
    });

    newAdmin = new User({
      fullName: body.name.trim(),
      username,
      password: hashedPassword,
      role: 'admin',
      permissions: body.permissions || [],
      isActive: true,
    });
    if (contactEmail) {
      newAdmin.email = contactEmail;
    } else {
      newAdmin.email = undefined;
    }
    applySchoolToAdminUser(newAdmin, school);
    await newAdmin.save();

    school.adminUserId = newAdmin._id;
    await school.save();
  } catch (createErr) {
    if (newAdmin?._id) {
      await User.deleteOne({ _id: newAdmin._id }).catch(() => {});
    }
    if (school?._id) {
      await School.deleteOne({ _id: school._id }).catch(() => {});
    }
    throw createErr;
  }

  try {
    const { provisionClassesForSchoolAdmin } = await import('../services/schoolClassProvisioning.js');
    await provisionClassesForSchoolAdmin(
      newAdmin._id,
      school.toObject(),
      schoolFields.productAssignments,
    );
  } catch (provErr) {
    console.error('Class provisioning failed after school CSV row (school kept):', provErr);
  }

  return {
    schoolId: String(school._id),
    adminId: String(newAdmin._id),
    schoolName: school.name,
    username,
  };
}

function parseSchoolCsvFile(fileBuffer, originalName) {
  let csvData;
  try {
    ({ csv: csvData } = spreadsheetBufferToCsv(fileBuffer, originalName));
  } catch (err) {
    throw new Error(`Failed to read uploaded file: ${err.message}`);
  }

  const lines = csvData.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) {
    throw new Error('File must have at least a header row and one data row');
  }

  const headers = parseCSVLine(lines[0]).map((h) => normalizeSchoolCsvHeader(h));
  const required = [
    'admin_name',
    'username',
    'password',
    'school_name',
    'school_code',
    'city',
    'district',
    'state',
    'product_code',
    'classes_from',
    'classes_to',
    'max_students',
  ];
  const missing = required.filter((h) => !headers.includes(h));
  if (missing.length) {
    throw new Error(`Missing required headers: ${missing.join(', ')}`);
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]).map((v) => String(v).trim().replace(/^"|"$/g, ''));
    if (values.every((v) => !v)) continue;
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? '';
    });
    rows.push({ rowNum: i + 1, row });
  }

  return rows;
}

/**
 * Bulk import schools from CSV/XLSX for super admin.
 */
export async function processSchoolCsvUpload(fileBuffer, originalName, actorUser) {
  const rows = parseSchoolCsvFile(fileBuffer, originalName);
  if (!rows.length) {
    throw new Error('No data rows found in file');
  }

  const created = [];
  const errors = [];

  for (const { rowNum, row } of rows) {
    try {
      const body = rowToCreateBody(row);
      const validationError = validateCreateBody(body);
      if (validationError) {
        errors.push(`Row ${rowNum}: ${validationError}`);
        continue;
      }
      const result = await createSchoolFromBody(body, actorUser);
      created.push(result);
    } catch (err) {
      if (err.code === 11000) {
        if (err.keyPattern?.schoolCode) {
          errors.push(`Row ${rowNum}: School code already exists`);
        } else if (err.keyPattern?.username) {
          errors.push(`Row ${rowNum}: Username already exists`);
        } else {
          errors.push(`Row ${rowNum}: Duplicate record (${err.message || 'unique constraint'})`);
        }
      } else {
        errors.push(`Row ${rowNum}: ${err.message || 'Failed to create school'}`);
      }
    }
  }

  return {
    created: created.length,
    createdSchools: created,
    errors,
    totalRows: rows.length,
  };
}
