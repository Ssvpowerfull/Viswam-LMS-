import XLSX from 'xlsx';
import OmrRoster from '../models/OmrRoster.js';
import User from '../models/User.js';

export const normalizeRosterRoll = value => String(value ?? '').trim().toUpperCase();
/** Matching key: children bubble "8", "08" or "008" for the same roll, so digit-only rolls
 * compare without leading zeros. Rolls are still stored exactly as entered. */
export const rosterRollKey = value => {
  const roll = normalizeRosterRoll(value);
  return /^\d+$/.test(roll) ? roll.replace(/^0+(?=\d)/, '') : roll;
};
export const rosterClass = value => String(value ?? '').trim().replace(/^(?:class|grade)\s*/i, '').replace(/(\d+)(?:st|nd|rd|th)$/i, '$1');
export const rosterSection = value => String(value ?? '').trim().toUpperCase();
/** Same roll number is a different student in another section. */
export const rosterStudentKey = (classNumber, rollNumber, section = '') =>
  `${rosterClass(classNumber)}:${rosterSection(section)}:${rosterRollKey(rollNumber)}`;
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
      const section = rosterSection(columns.section >= 0 ? row[columns.section] : '');
      if (!rollNumber && !studentName && !classNumber) continue;
      const where = `${sheetName}, row ${index + 1}`;
      if (!rollNumber || !studentName || !classNumber) { errors.push(`${where}: roll number, student name and class are required`); continue; }
      if (!/^\d{1,10}$/.test(rollNumber)) { errors.push(`${where}: roll number must contain 1–10 digits (keep leading zeros)`); continue; }
      if (studentName.length > 150 || classNumber.length > 20) { errors.push(`${where}: name or class is too long`); continue; }
      const key = rosterStudentKey(classNumber, rollNumber, section);
      if (seen.has(key)) {
        const sectionLabel = section ? ` section ${section}` : '';
        errors.push(`${where}: duplicate roll ${rollNumber} in class ${classNumber}${sectionLabel}`);
        continue;
      }
      seen.add(key);
      students.push({ rollNumber, studentName, classNumber, section, programme: text(row[columns.programme]) });
    }
  }
  if (!foundHeader) errors.push('Could not find the Roll Numbers, Full Name of the Student and Class columns.');
  if (!students.length && !errors.length) errors.push('No students found in the file.');
  if (students.length > 10000) errors.push('Upload at most 10,000 students at a time.');
  if (errors.length) { const error = new Error(errors.slice(0, 12).join('\n')); error.status = 400; throw error; }
  return { schoolName, state, students };
}

export function matchRosterStudent(students, roll, classNumber, section) {
  const rollNorm = rosterRollKey(roll);
  const classNorm = classNumber ? rosterClass(classNumber) : '';
  const sectionNorm = rosterSection(section);
  const byRollAndClass = (students || []).filter(s => rosterRollKey(s.rollNumber) === rollNorm
    && (!classNorm || rosterClass(s.classNumber) === classNorm));
  if (!byRollAndClass.length) return null;
  if (sectionNorm) {
    const bySection = byRollAndClass.filter(s => rosterSection(s.section) === sectionNorm);
    if (bySection.length === 1) return bySection[0];
    if (bySection.length > 1) return null;
    // Lists saved before section was part of the identity have a blank section.
    const blank = byRollAndClass.filter(s => !rosterSection(s.section));
    const named = byRollAndClass.some(s => rosterSection(s.section));
    if (blank.length === 1 && !named) return blank[0];
    return null;
  }
  return byRollAndClass.length === 1 ? byRollAndClass[0] : null;
}

function accountMatchesClass(account, classNumber) {
  const accountClass = account.assignedClass?.classNumber || account.classNumber;
  return !classNumber || !accountClass || rosterClass(accountClass) === rosterClass(classNumber);
}

function pickAccount(accounts, classNumber, section) {
  const classMatches = accounts.filter(account => accountMatchesClass(account, classNumber));
  const sectionNorm = rosterSection(section);
  if (!sectionNorm) return classMatches.length === 1 ? classMatches[0] : null;
  const sectionMatches = classMatches.filter(account => rosterSection(account.assignedClass?.section) === sectionNorm);
  if (sectionMatches.length === 1) return sectionMatches[0];
  if (sectionMatches.length > 1) return null;
  const unlabeled = classMatches.filter(account => !rosterSection(account.assignedClass?.section));
  return unlabeled.length === 1 && classMatches.length === unlabeled.length ? unlabeled[0] : null;
}

/** Never use a roster document id as a student account id. */
export async function findOmrStudent(schoolAdminId, rollNumber, classNumber, section) {
  if (!schoolAdminId || !rollNumber) return null;
  const roll = normalizeRosterRoll(rollNumber);
  const sectionNorm = rosterSection(section);
  const roster = await OmrRoster.findOne({ schoolAdminId }).lean();
  const entry = matchRosterStudent(roster?.students, roll, classNumber, section);
  const accounts = await User.find({ role: 'student', assignedAdmin: schoolAdminId,
    $or: [{ rollNumber: roll }, { username: roll }] })
    .select('_id fullName classNumber assignedClass')
    .populate('assignedClass', 'classNumber section')
    .lean();
  const account = pickAccount(accounts, classNumber, section);
  if (entry) return { _id: account?._id, fullName: entry.studentName, nameSource: 'roster' };
  // An ambiguous imported roll must not silently fall through to an account.
  const rosterHits = (roster?.students || []).filter(student => rosterRollKey(student.rollNumber) === rosterRollKey(roll)
    && (!classNumber || rosterClass(student.classNumber) === rosterClass(classNumber))
    && (!sectionNorm || !rosterSection(student.section) || rosterSection(student.section) === sectionNorm));
  if (rosterHits.length) return null;
  return account ? { ...account, nameSource: 'account' } : null;
}

/** Resolve names at read time too, so older results and later roster corrections agree. */
export async function hydrateOmrStudentNames(rows) {
  const ids = [...new Set(rows.map(r => String(r.schoolAdminId || '')).filter(Boolean))];
  if (!ids.length) return rows;
  const rosters = await OmrRoster.find({ schoolAdminId: { $in: ids } }).lean();
  const bySchool = new Map(rosters.map(r => {
    const index = new Map();
    const byClassRoll = new Map();
    for (const student of r.students) {
      const key = rosterStudentKey(student.classNumber, student.rollNumber, student.section);
      index.set(key, index.has(key) ? null : student);
      const broad = `${rosterClass(student.classNumber)}:${rosterRollKey(student.rollNumber)}`;
      byClassRoll.set(broad, byClassRoll.has(broad) ? null : student);
    }
    return [String(r.schoolAdminId), { index, byClassRoll }];
  }));
  for (const row of rows) {
    // Imported names must never survive removal of their shared roster entry.
    if (row.studentNameSource === 'roster') { row.studentName = undefined; row.studentFound = false; }
    const school = bySchool.get(String(row.schoolAdminId));
    if (!school) continue;
    const section = rosterSection(row.section);
    const specificKey = rosterStudentKey(row.classNumber, row.rollNumber, section);
    const broad = school.byClassRoll.get(`${rosterClass(row.classNumber)}:${rosterRollKey(row.rollNumber)}`);
    let match = null;
    if (section && school.index.has(specificKey)) match = school.index.get(specificKey);
    else if (!section) match = broad || null;
    else if (broad && !rosterSection(broad.section)) match = broad;
    if (match) { row.studentName = match.studentName; row.studentFound = true; row.studentNameSource = 'roster'; }
  }
  return rows;
}
