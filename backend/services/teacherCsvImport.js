import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Subject from '../models/Subject.js';
import { cleanCsvCell } from '../utils/csv-encoding.js';
import { spreadsheetBufferToCsv } from '../utils/spreadsheet-to-csv.js';
import { isValidSchoolBoard, normalizeSchoolBoard } from '../constants/boards.js';
import { normalizePhoneTenDigits } from './schoolService.js';
import { isPublishedSamplePassword, PUBLISHED_SAMPLE_PASSWORD_ERROR } from '../utils/samplePasswords.js';

import {
  buildAccountLookupFilter,
  isValidUsername,
  normalizeLoginId,
  usernameFromEmail,
} from '../utils/loginIdentity.js';

const SCALAR_HEADER_KEYS = new Set([
  'name',
  'username',
  'email',
  'password',
  'phone',
  'department',
  'departmer',
  'dept',
  'qualifications',
  'qualificatic',
  'qualification',
  'subjects',
  'subject',
  'productcode',
  'productcodes',
  'product',
  'classnumbers',
  'classes',
  'classnumber',
]);

const HEADER_ALIASES = {
  departmer: 'department',
  dept: 'department',
  qualificatic: 'qualifications',
  qualification: 'qualifications',
  login: 'username',
  userid: 'username',
  product: 'productcode',
  products: 'productcode',
  productcodes: 'productcode',
  class: 'classnumbers',
  classnumber: 'classnumbers',
  classnos: 'classnumbers',
  levels: 'classnumbers',
  assignedclasses: 'classnumbers',
};

export const TEACHER_CSV_HEADERS =
  'name,username,password,productcode,classnumbers,subjects,phone,email,qualifications';


export function buildTeacherCsvTemplateContent() {
  return `${TEACHER_CSV_HEADERS}\n`;
}

function parseDelimitedList(raw) {
  return String(raw || '')
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeClassNumberToken(raw) {
  return String(raw || '')
    .replace(/^class\s*[-_]?\s*/i, '')
    .replace(/^level\s*[-_]?\s*/i, '')
    .trim();
}

/** Build teacher productAssignments from CSV row columns. */
export function buildTeacherProductAssignmentsFromRow(row) {
  const productCodes = parseDelimitedList(row.productcode || row.productcodes);
  const classNumbers = parseDelimitedList(row.classnumbers || row.classes)
    .map(normalizeClassNumberToken)
    .filter(Boolean);
  const subjects = parseDelimitedList(row.subjects || row.subject);

  if (!productCodes.length || !classNumbers.length) return [];

  return productCodes.map((productCode) => ({
    productCode,
    classLicenses: classNumbers.map((classNumber) => ({
      classNumber,
      subjects,
    })),
  }));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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

/** Normalize phone from CSV (handles Excel scientific notation). */
export function normalizePhoneFromCsv(raw) {
  if (raw === undefined || raw === null || raw === '') return '';
  let s = String(raw).trim();
  if (/e[+-]?\d+/i.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) s = String(Math.round(n));
  }
  return normalizePhoneTenDigits(s);
}

/**
 * Collect subject names from a row: "subjects" column (comma-separated) plus extra columns
 * (e.g. Mathematics in F, Physics in G with no header).
 */
export function collectSubjectNamesFromRow(headers, values) {
  const subjects = new Set();

  headers.forEach((rawHeader, idx) => {
    const h = normalizeCsvHeader(rawHeader);
    const val = String(values[idx] ?? '').trim();
    if (!val) return;

    if (h === 'subjects' || h === 'subject') {
      val.split(/[,;|]/).forEach((part) => {
        const t = part.trim();
        if (t) subjects.add(t);
      });
      return;
    }

    if (!SCALAR_HEADER_KEYS.has(h)) {
      subjects.add(val);
    }
  });

  return [...subjects];
}

/**
 * Find active subject by name + board, or create it for the school admin's board.
 */
export async function findOrCreateSubjectForBoard(subjectName, board, department = '') {
  const baseName = String(subjectName || '').trim();
  if (!baseName) return { subject: null, created: false };

  const boardNorm = normalizeSchoolBoard(board);
  const displayName = baseName.split('__deleted__')[0].trim();

  let subject = await Subject.findOne({
    board: boardNorm,
    isActive: true,
    name: { $regex: new RegExp(`^${escapeRegex(displayName)}$`, 'i') },
  });

  if (subject) {
    return { subject, created: false };
  }

  subject = await Subject.create({
    name: displayName,
    board: boardNorm,
    isActive: true,
    createdBy: 'super-admin',
    department: String(department || '').trim() || undefined,
  });

  return { subject, created: true };
}

/**
 * Process teacher CSV/XLSX buffer for a school admin.
 */
export async function processTeacherCsvUpload(fileBuffer, originalName, adminId) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
    throw new Error('Invalid admin ID');
  }

  const admin = await User.findById(adminId).select('board curriculumBoard schoolName role').lean();
  if (!admin || admin.role !== 'admin') {
    throw new Error('Admin not found');
  }

  const board =
    admin.board && isValidSchoolBoard(String(admin.board).toUpperCase())
      ? normalizeSchoolBoard(admin.board)
      : admin.curriculumBoard
        ? normalizeSchoolBoard(admin.curriculumBoard)
        : 'ASLI_EXCLUSIVE_SCHOOLS';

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

  const validAdminId = new mongoose.Types.ObjectId(String(adminId));
  const createdTeachers = [];
  const createdSubjects = [];
  const existingSubjects = [];
  const errors = [];
  const seenSubjectNames = new Set();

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
          : usernameFromEmail(contactEmail, 'teacher');
      }

      if (!name || !username) {
        errors.push(`Row ${i + 1}: name and username are required`);
        continue;
      }
      if (!isValidUsername(username)) {
        errors.push(`Row ${i + 1}: invalid username (3–40 chars: letters, numbers, . _ -)`);
        continue;
      }

      const password = String(row.password || '').trim();
      if (!password || password.length < 6) {
        errors.push(`Row ${i + 1}: password is required (minimum 6 characters)`);
        continue;
      }
      if (isPublishedSamplePassword(password)) {
        errors.push(`Row ${i + 1}: ${PUBLISHED_SAMPLE_PASSWORD_ERROR}`);
        continue;
      }

      const existingTeacher = await Teacher.findOne(buildAccountLookupFilter(username));
      if (existingTeacher) {
        errors.push(`Row ${i + 1}: Teacher with username ${username} already exists`);
        continue;
      }

      const subjectNames = collectSubjectNamesFromRow(headers, values);
      const productRows = buildTeacherProductAssignmentsFromRow(row);

      if (!productRows.length && !subjectNames.length) {
        errors.push(
          `Row ${i + 1}: assign productcode + classnumbers + subjects, or legacy subjects column`,
        );
        continue;
      }

      const subjectIds = [];
      const department = String(row.department || '').trim();

      if (productRows.length) {
        try {
          const { validateTeacherProductAssignments } = await import(
            './teacherProductScope.js'
          );
          await validateTeacherProductAssignments(validAdminId, productRows);
        } catch (assignErr) {
          errors.push(`Row ${i + 1}: ${assignErr.message}`);
          continue;
        }
      }

      for (const subjectName of productRows.length ? [] : subjectNames) {
        const key = `${board}::${subjectName.toLowerCase()}`;
        try {
          const { subject, created } = await findOrCreateSubjectForBoard(
            subjectName,
            board,
            department
          );
          if (!subject) continue;
          subjectIds.push(subject._id);
          if (created && !seenSubjectNames.has(key)) {
            seenSubjectNames.add(key);
            createdSubjects.push({ name: subject.name, id: subject._id.toString() });
          } else if (!created && !seenSubjectNames.has(key)) {
            seenSubjectNames.add(key);
            existingSubjects.push({ name: subject.name, id: subject._id.toString() });
          }
        } catch (subErr) {
          errors.push(`Row ${i + 1}: Subject "${subjectName}" — ${subErr.message}`);
        }
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      const newTeacher = new Teacher({
        fullName: name,
        username,
        email:
          contactEmail && contactEmail !== username
            ? contactEmail
            : undefined,
        phone: normalizePhoneFromCsv(row.phone),
        department,
        qualifications: String(row.qualifications || '').trim(),
        subjects: subjectIds,
        password: hashedPassword,
        isActive: true,
        adminId: validAdminId,
        board,
        school: admin.schoolName || '',
        role: 'teacher',
      });

      if (productRows.length) {
        const {
          provisionClassesForTeacherProducts,
          syncTeacherLegacyFieldsFromProducts,
        } = await import('./teacherProductScope.js');
        newTeacher.productAssignments = productRows;
        await provisionClassesForTeacherProducts(validAdminId, productRows);
        await syncTeacherLegacyFieldsFromProducts(newTeacher, productRows);
      }

      await newTeacher.save();
      createdTeachers.push({
        id: newTeacher._id.toString(),
        name: newTeacher.fullName,
        email: newTeacher.email,
        department: newTeacher.department,
        subjects: newTeacher.subjects?.length ?? subjectIds.length,
        subjectNames: subjectNames,
        productCodes: productRows.map((r) => r.productCode),
        classNumbers: productRows.flatMap((r) =>
          (r.classLicenses || []).map((s) => s.classNumber),
        ),
      });
    } catch (error) {
      errors.push(`Row ${i + 1}: ${error.message}`);
    }
  }

  let message = `Created ${createdTeachers.length} teacher(s).`;
  if (createdSubjects.length > 0) {
    message += ` Created ${createdSubjects.length} new subject(s) on Subject Management.`;
  }
  if (existingSubjects.length > 0) {
    message += ` Linked ${existingSubjects.length} existing subject(s).`;
  }
  if (errors.length > 0) {
    message += ` ${errors.length} error(s).`;
  }

  return {
    message,
    createdTeachers,
    createdSubjects,
    existingSubjects,
    errors: errors.length > 0 ? errors : undefined,
  };
}
