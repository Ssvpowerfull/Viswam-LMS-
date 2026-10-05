import XLSX from 'xlsx';
import OmrRoster from '../models/OmrRoster.js';
import User from '../models/User.js';

export const normalizeRosterRoll = value => String(value ?? '').trim().toUpperCase();
export const rosterClass = value => String(value ?? '').trim().replace(/^(?:class|grade)\s*/i, '').replace(/(\d+)(?:st|nd|rd|th)$/i, '$1');
const label = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text = value => String(value ?? '').trim();
const aliases = {
  rollNumber: ['rollnumbers', 'rollnumber', 'rollno', 'roll', 'studentrollnumber'],
  studentName: ['fullnameofthestudent', 'studentname', 'fullname', 'name', 'nameofthestudent'],
  classNumber: ['class', 'classnumber', 'grade'],
  section: ['section', 'sec'],
};

/** Handles a plain CSV table or a school cover block followed by a roster table. */
export function parseOmrRoster(buffer) {
  let book;
  try { book = XLSX.read(buffer, { type: 'buffer', raw: true, cellText: true, sheetRows: 10050 }); }
  catch { const error = new Error('Could not read this spreadsheet. Save it as Excel (.xlsx) or CSV and try again.'); error.status = 400; throw error; }
  const students = [], errors = [], seen = new Set();
  let schoolName = '', state = '', foundHeader = false;
  for (const sheetName of book.SheetNames) {
    if (book.Sheets[sheetName]['!fullref']) errors.push(`${sheetName}: too many rows (maximum 10,000 students)`);
    const rows = XLSX.utils.sheet_to_json(book.Sheets[sheetName], { header: 1, raw: false, defval: '' });
    let columns = null;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const keys = row.map(label);
      const header = Object.fromEntries(Object.entries(aliases).map(([key, names]) => [key, keys.findIndex(k => names.includes(k))]));
      if (header.rollNumber >= 0 && header.studentName >= 0 && header.classNumber >= 0) {
        columns = { ...header, programme: keys.findIndex(k => k.startsWith('programme') || k.startsWith('program')) };
        foundHeader = true;
        continue;
      }
      if (!columns) {
        const first = keys.findIndex(Boolean);
        const value = row.slice(first + 1).find(v => text(v));
        if (keys[first] === 'schoolname' && value) schoolName = text(value);
        if (keys[first] === 'state' && value) {
          if (state && label(state) !== label(value)) errors.push(`${sheetName}: conflicting school states`);
          state = text(value);
        }
        continue;
      }
      const rollNumber = normalizeRosterRoll(row[columns.rollNumber]);
      const studentName = text(row[columns.studentName]);
      const classNumber = rosterClass(row[columns.classNumber]);
      if (!rollNumber && !studentName && !classNumber) continue;
      const where = `${sheetName}, row ${index + 1}`;
      if (!rollNumber || !studentName || !classNumber) { errors.push(`${where}: roll number, student name and class are required`); continue; }
      if (!/^\d{1,10}$/.test(rollNumber)) { errors.push(`${where}: roll number must contain 1–10 digits (keep leading zeros)`); continue; }
      if (studentName.length > 150 || classNumber.length > 20) { errors.push(`${where}: name or class is too long`); continue; }
      const key = `${classNumber}:${rollNumber}`;
      if (seen.has(key)) { errors.push(`${where}: duplicate roll ${rollNumber} in class ${classNumber}`); continue; }
      seen.add(key);
      students.push({ rollNumber, studentName, classNumber,
        section: text(row[columns.section]).toUpperCase(), programme: text(row[columns.programme]) });
    }
  }
  if (!foundHeader) errors.push('Could not find the Roll Numbers, Full Name of the Student and Class columns.');
  if (!students.length && !errors.length) errors.push('No students found in the file.');
  if (students.length > 10000) errors.push('Upload at most 10,000 students at a time.');
  if (errors.length) { const error = new Error(errors.slice(0, 12).join('\n')); error.status = 400; throw error; }
  return { schoolName, state, students };
}

export function matchRosterStudent(students, roll, classNumber) {
  const matches = (students || []).filter(s => normalizeRosterRoll(s.rollNumber) === normalizeRosterRoll(roll)
    && (!classNumber || rosterClass(s.classNumber) === rosterClass(classNumber)));
  return matches.length === 1 ? matches[0] : null;
}

/** Never use a roster document id as a student account id. */
export async function findOmrStudent(schoolAdminId, rollNumber, classNumber) {
  if (!schoolAdminId || !rollNumber) return null;
  const roll = normalizeRosterRoll(rollNumber);
  const roster = await OmrRoster.findOne({ schoolAdminId }).lean();
  const entry = matchRosterStudent(roster?.students, roll, classNumber);
  const accounts = await User.find({ role: 'student', assignedAdmin: schoolAdminId,
    $or: [{ rollNumber: roll }, { username: roll }] }).select('_id fullName classNumber').lean();
  const eligible = accounts.filter(a => !classNumber || !a.classNumber || rosterClass(a.classNumber) === rosterClass(classNumber));
  const account = eligible.length === 1 ? eligible[0] : null;
  if (entry) return { _id: account?._id, fullName: entry.studentName };
  // An ambiguous imported roll must not silently fall through to an account.
  if (roster?.students.some(s => normalizeRosterRoll(s.rollNumber) === roll
    && (!classNumber || rosterClass(s.classNumber) === rosterClass(classNumber)))) return null;
  return account;
}

/** Resolve names at read time too, so older results and later roster corrections agree. */
export async function hydrateOmrStudentNames(rows) {
  const ids = [...new Set(rows.map(r => String(r.schoolAdminId || '')).filter(Boolean))];
  if (!ids.length) return rows;
  const rosters = await OmrRoster.find({ schoolAdminId: { $in: ids } }).lean();
  const bySchool = new Map(rosters.map(r => {
    const index = new Map();
    for (const student of r.students) {
      const key = `${rosterClass(student.classNumber)}:${normalizeRosterRoll(student.rollNumber)}`;
      index.set(key, index.has(key) ? null : student);
    }
    return [String(r.schoolAdminId), index];
  }));
  for (const row of rows) {
    const match = bySchool.get(String(row.schoolAdminId))?.get(`${rosterClass(row.classNumber)}:${normalizeRosterRoll(row.rollNumber)}`);
    if (match) { row.studentName = match.studentName; row.studentFound = true; }
  }
  return rows;
}
