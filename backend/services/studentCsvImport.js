import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Class from '../models/Class.js';
import { cleanCsvCell } from '../utils/csv-encoding.js';
import { spreadsheetBufferToCsv } from '../utils/spreadsheet-to-csv.js';
import { normalizePhoneTenDigits } from './schoolService.js';
import {
  normalizeProductCode,
  productCodeToLegacyBoard,
  resolvePrimaryProductCode,
} from '../constants/products.js';
import { assertCanEnrollStudentInClass } from './productLicenseService.js';
import { isPublishedSamplePassword, PUBLISHED_SAMPLE_PASSWORD_ERROR } from '../utils/samplePasswords.js';

import {
  buildAccountLookupFilter,
  isValidUsername,
  normalizeLoginId,
  usernameFromEmail,
} from '../utils/loginIdentity.js';

export const STUDENT_CSV_HEADERS =
  'name,username,password,classnumber,section,productcode,phone,email,rollnumber';


export function buildStudentCsvTemplateContent() {
  return `${STUDENT_CSV_HEADERS}\n`;
}

const HEADER_ALIASES = {
  classnumb: 'classnumber',
  class: 'classnumber',
  sec: 'section',
  pwd: 'password',
  product: 'productcode',
  book: 'productcode',
  login: 'username',
  userid: 'username',
  rollno: 'rollnumber',
  roll: 'rollnumber',
};

export function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(cleanCsvCell(current));
      current = '';
    } else {
      current += char;
    }
  }
  result.push(cleanCsvCell(current));
  return result;
}

export function normalizeCsvHeader(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^"|"$/g, '');
  return HEADER_ALIASES[s] || s;
}

function normalizeSection(raw, fallback = 'A') {
  const s = String(raw ?? '').trim();
  if (!s) return String(fallback || 'A').toUpperCase().slice(0, 1) || 'A';
  const upper = s.toUpperCase();
  if (/^[A-Z]$/.test(upper)) return upper;
  const letter = upper.match(/\b([A-Z])\b/)?.[1];
  return letter || fallback || 'A';
}

/** Parse class number; optional section column overrides suffix parsing. */
export function parseClassAndSection(classValue, sectionColumn) {
  if (!classValue || String(classValue).trim() === '' || String(classValue).toLowerCase() === 'unassigned') {
    return { classNumber: null, section: normalizeSection(sectionColumn, 'A') };
  }

  const classStr = String(classValue).trim();
  let sectionFromClass = 'A';
  const sectionMatch = classStr.match(/[-_\s]?([A-Z])$/i);
  if (sectionMatch) {
    sectionFromClass = sectionMatch[1].toUpperCase();
  }

  const section = sectionColumn
    ? normalizeSection(sectionColumn, sectionFromClass)
    : sectionFromClass;

  let classNumber = classStr
    .replace(/^class\s*[-_]?\s*/i, '')
    .replace(/[-_\s]?[A-Z]$/i, '')
    .trim();

  if (!classNumber) {
    classNumber = classStr.replace(/[-_\s]?[A-Z]$/i, '').trim();
  }

  return { classNumber, section };
}

/** Find or create class + section for a school admin (manual add or CSV). */
export async function getOrCreateClassForAdmin(
  admin,
  adminUserId,
  classNumber,
  section,
  productCodeOverride,
) {
  if (!classNumber || String(classNumber).trim() === '' || classNumber === 'Unassigned') {
    return null;
  }

  const validAdminId = new mongoose.Types.ObjectId(String(adminUserId));
  const sectionNorm = normalizeSection(section, 'A');
  const classNum = String(classNumber).trim();

  let classDoc = await Class.findOne({
    classNumber: classNum,
    section: sectionNorm,
    assignedAdmin: validAdminId,
  });

  const { getProductAssignmentsForAdmin, resolveProductCodeForClassNumber } = await import(
    './productLicenseService.js'
  );
  const assignments = await getProductAssignmentsForAdmin(validAdminId);
  const productCode =
    normalizeProductCode(productCodeOverride) ||
    resolveProductCodeForClassNumber(classNum, assignments);

  if (classDoc) {
    if (productCode && !normalizeProductCode(classDoc.productCode)) {
      classDoc.productCode = productCode;
      await classDoc.save();
    }
    return classDoc;
  }

  const legacyBoard =
    admin.board || productCodeToLegacyBoard(productCode || resolvePrimaryProductCode(admin));
  classDoc = await Class.create({
    classNumber: classNum,
    section: sectionNorm,
    name: `Class ${classNum}-${sectionNorm}`,
    description: 'Auto-created for student',
    board: legacyBoard,
    productCode: productCode || '',
    school: admin.schoolName || '',
    assignedAdmin: validAdminId,
    isActive: true,
    assignedSubjects: [],
  });

  return classDoc;
}

/**
 * Bulk import students from CSV/XLSX for a school admin.
 */
export async function processStudentCsvUpload(fileBuffer, originalName, adminId) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
    throw new Error('Invalid admin ID');
  }

  const admin = await User.findById(adminId)
    .select('board schoolName role productCodes primaryProductCode schoolId')
    .lean();
  if (!admin || admin.role !== 'admin') {
    throw new Error('Admin not found');
  }

  const defaultProductCode = resolvePrimaryProductCode(admin);
  if (!defaultProductCode) {
    throw new Error(
      'School has no book products assigned. Contact your distributor before uploading students.',
    );
  }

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

  const headers = parseCSVLine(lines[0]).map((h) => normalizeCsvHeader(h));
  const hasLoginColumn = headers.includes('username') || headers.includes('email');
  const missingHeaders = ['name', 'password'].filter((h) => !headers.includes(h));
  if (!hasLoginColumn) missingHeaders.push('username');
  if (missingHeaders.length > 0) {
    throw new Error(`Missing required headers: ${missingHeaders.join(', ')}`);
  }

  if (!headers.includes('classnumber')) {
    throw new Error('Missing class header. Please include "classnumber" column');
  }

  if (!headers.includes('section')) {
    throw new Error('Missing section column. Please include "section" (e.g. A, B, C)');
  }

  const validAdminId = new mongoose.Types.ObjectId(String(adminId));
  const createdUsers = [];
  const errors = [];
  const createdClasses = new Map();

  const getOrCreateClass = async (classNumber, section, productCode) => {
    const classKey = `${classNumber}-${section}-${productCode || ''}`;
    if (createdClasses.has(classKey)) {
      return createdClasses.get(classKey);
    }
    const classDoc = await getOrCreateClassForAdmin(
      admin,
      validAdminId,
      classNumber,
      section,
      productCode,
    );
    if (classDoc) createdClasses.set(classKey, classDoc);
    return classDoc;
  };

  const allowed = (admin.productCodes || []).map(normalizeProductCode);
  const needsExplicitProduct = allowed.length > 1;

  for (let i = 1; i < lines.length; i++) {
    try {
      const values = parseCSVLine(lines[i]).map((v) => String(v).trim().replace(/^"|"$/g, ''));

      if (values.every((v) => !v)) continue;

      const row = {};
      headers.forEach((header, index) => {
        row[header] = values[index] ?? '';
      });

      const name = String(row.name || '').trim();
      let username = normalizeLoginId(row.username || '');
      const contactEmail = String(row.email || '').trim().toLowerCase();
      if (!username && contactEmail) {
        username = isValidUsername(contactEmail)
          ? normalizeLoginId(contactEmail)
          : usernameFromEmail(contactEmail, 'student');
      }
      const plainPassword = String(row.password || '').trim();

      if (!name || !username) {
        errors.push(`Row ${i + 1}: name and username are required`);
        continue;
      }
      if (!isValidUsername(username)) {
        errors.push(`Row ${i + 1}: invalid username (3–40 chars: letters, numbers, . _ -)`);
        continue;
      }

      if (!plainPassword || plainPassword.length < 6) {
        errors.push(`Row ${i + 1}: password is required (min 6 characters)`);
        continue;
      }
      if (isPublishedSamplePassword(plainPassword)) {
        errors.push(`Row ${i + 1}: ${PUBLISHED_SAMPLE_PASSWORD_ERROR}`);
        continue;
      }

      const existingUser = await User.findOne(buildAccountLookupFilter(username));
      if (existingUser) {
        errors.push(`Row ${i + 1}: Student with username ${username} already exists`);
        continue;
      }

      const classValue = row.classnumber || row.class || '';
      const { classNumber, section } = parseClassAndSection(classValue, row.section);

      const productCode = normalizeProductCode(row.productcode) || defaultProductCode;
      if (needsExplicitProduct && !normalizeProductCode(row.productcode)) {
        errors.push(
          `Row ${i + 1}: productcode is required — school has multiple licensed products (${allowed.join(', ')})`,
        );
        continue;
      }
      if (allowed.length && !allowed.includes(productCode)) {
        errors.push(`Row ${i + 1}: Product "${productCode}" is not licensed for this school`);
        continue;
      }

      let assignedClass = null;
      if (classNumber && classNumber !== 'Unassigned') {
        try {
          assignedClass = await getOrCreateClass(classNumber, section, productCode);
        } catch (classError) {
          errors.push(
            `Row ${i + 1}: Failed to create class ${classNumber}-${section}: ${classError.message}`
          );
          continue;
        }
      }

      if (!assignedClass?._id) {
        errors.push(`Row ${i + 1}: classnumber and section are required for licensed enrollment`);
        continue;
      }

      try {
        await assertCanEnrollStudentInClass(validAdminId, assignedClass._id, productCode);
      } catch (licenseErr) {
        errors.push(`Row ${i + 1}: ${licenseErr.message}`);
        continue;
      }

      const hashedPassword = await bcrypt.hash(plainPassword, 12);
      const legacyBoard =
        admin.board || productCodeToLegacyBoard(productCode);

      const newUser = await User.create({
        fullName: name,
        username,
        email:
          contactEmail && contactEmail !== username
            ? contactEmail
            : undefined,
        classNumber: classNumber || 'Unassigned',
        phone: normalizePhoneTenDigits(row.phone),
        rollNumber: String(row.rollnumber || '').trim(),
        password: hashedPassword,
        role: 'student',
        isActive: true,
        assignedAdmin: validAdminId,
        assignedClass: assignedClass._id,
        board: legacyBoard,
        primaryProductCode: productCode,
        licensedProductCode: productCode,
        schoolName: admin.schoolName || '',
        schoolId: admin.schoolId || null,
      });

      createdUsers.push({
        id: newUser._id.toString(),
        name: newUser.fullName,
        username: newUser.username,
        email: newUser.email,
        classNumber: newUser.classNumber,
        rollNumber: newUser.rollNumber,
        section,
        productCode,
        class: assignedClass
          ? `${assignedClass.classNumber}-${assignedClass.section}`
          : 'Unassigned',
      });
    } catch (error) {
      errors.push(`Row ${i + 1}: ${error.message}`);
    }
  }

  const classesCreated = createdClasses.size;
  let message = `Created ${createdUsers.length} student(s).`;
  if (classesCreated > 0) {
    message += ` Created or linked ${classesCreated} class section(s).`;
  }
  if (errors.length > 0) {
    message += ` ${errors.length} error(s).`;
  }

  return {
    message,
    createdUsers,
    classesCreated,
    errors: errors.length > 0 ? errors : undefined,
  };
}
