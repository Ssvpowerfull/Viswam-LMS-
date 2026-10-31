import OmrSheetResult from '../models/OmrSheetResult.js';
import OmrScanJob from '../models/OmrScanJob.js';
import OmrAssessment from '../models/OmrAssessment.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import mongoose from 'mongoose';
import { matchRosterStudent, normalizeRosterRoll, rosterClass, rosterSection, rosterStudentKey } from './omrRoster.js';

export function rosterError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function validateRosterStudents(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000) {
    throw rosterError('Provide between 1 and 10,000 students. Use Delete uploaded list to remove the entire list.');
  }
  const seen = new Set();
  return rows.map((row, index) => {
    const student = {
      rollNumber: normalizeRosterRoll(row?.rollNumber),
      studentName: String(row?.studentName ?? '').trim(),
      classNumber: rosterClass(row?.classNumber),
      section: rosterSection(row?.section),
      programme: String(row?.programme ?? '').trim(),
    };
    if (!/^\d{1,10}$/.test(student.rollNumber) || !student.studentName || !student.classNumber) {
      throw rosterError(`Row ${index + 1}: a 1–10 digit roll number, student name and class are required.`);
    }
    if (student.studentName.length > 150 || student.classNumber.length > 20 || student.section.length > 20 || student.programme.length > 150) {
      throw rosterError(`Row ${index + 1}: name, class, section or programme is too long.`);
    }
    const key = rosterStudentKey(student.classNumber, student.rollNumber, student.section);
    if (seen.has(key)) throw rosterError(`Row ${index + 1}: duplicate roll number in the same class and section.`);
    seen.add(key);
    return student;
  });
}

export function assertRosterVersion(roster, version) {
  if (version === undefined || version === null || version === '' || !Number.isSafeInteger(Number(version)) || Number(version) < 0) {
    throw rosterError('Reload the uploaded list before making changes.');
  }
  if (Number(version) !== (roster.__v || 0)) {
    throw rosterError('This list changed in another login. Reload it before saving or deleting.', 409);
  }
}

export const rosterRevision = roster => roster ? `${roster._id}:${roster.__v || 0}` : 'none';
export function assertRosterRevision(roster, revision) {
  if (typeof revision !== 'string' || !revision) throw rosterError('Reload the uploaded list before making changes.');
  if (revision !== rosterRevision(roster)) throw rosterError('This list changed in another login. Reload it before saving or deleting.', 409);
}

// Imported names are resolved from the live roster. Remove older denormalized
// copies before changing/deleting it, including copies in completed scan jobs.
// If cleanup fails, the roster stays intact and its names still resolve normally.
export async function clearOmrRosterNameCopies(schoolAdminId, students) {
  const imported = row => {
    const match = matchRosterStudent(students, row.rollNumber, row.classNumber, row.section);
    return row.studentNameSource === 'roster' || (!row.studentNameSource && match && match.studentName === row.studentName);
  };
  const sheets = await OmrSheetResult.find({ schoolAdminId })
    .select('_id rollNumber classNumber section studentName studentNameSource').lean();
  const ops = sheets.filter(imported).map(row => ({ updateOne: {
    filter: { _id: row._id, schoolAdminId, studentName: row.studentName ?? null,
      studentNameSource: row.studentNameSource ?? null },
    update: { $unset: { studentName: 1 }, $set: { studentNameSource: 'roster', studentFound: false } },
  } }));
  if (ops.length) await OmrSheetResult.bulkWrite(ops);

  const [users, teachers] = await Promise.all([
    User.find({ role: 'teacher', assignedAdmin: schoolAdminId }).select('_id').lean(),
    Teacher.find({ adminId: schoolAdminId }).select('_id').lean(),
  ]);
  const owners = [...users, ...teachers].map(row => String(row._id));
  const jobs = await OmrScanJob.find({ $or: [
    { 'result.schoolAdminId': String(schoolAdminId) },
    { owner: { $in: owners }, 'result.schoolAdminId': { $in: [null, ''] } },
  ] }).select('_id result input.body').lean();
  const assessmentIds = [...new Set(jobs.map(job => job.input?.body?.assessmentId).filter(value => mongoose.isValidObjectId(value)))];
  const assessments = assessmentIds.length ? await OmrAssessment.find({ _id: { $in: assessmentIds } }).select('_id classNumber').lean() : [];
  const classes = new Map(assessments.map(row => [String(row._id), row.classNumber]));
  const jobOps = jobs.flatMap(job => {
    if (!job.result) return [];
    const row = { ...job.result, classNumber: job.result.classNumber || classes.get(String(job.input?.body?.assessmentId)),
      section: job.result.section || job.input?.body?.section };
    if (!imported(row)) return [];
    return [{ updateOne: { filter: { _id: job._id, 'result.studentName': row.studentName ?? null,
      'result.studentNameSource': row.studentNameSource ?? null, 'result.schoolAdminId': job.result.schoolAdminId ?? null }, update: {
      $unset: { 'result.studentName': 1 },
      $set: { 'result.studentNameSource': 'roster', 'result.studentFound': false,
        'result.schoolAdminId': String(schoolAdminId), 'result.classNumber': row.classNumber || '', 'result.section': row.section || '' },
    } } }];
  });
  if (jobOps.length) await OmrScanJob.bulkWrite(jobOps);
}
