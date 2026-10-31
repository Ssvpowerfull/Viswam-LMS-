import mongoose from 'mongoose';
import OmrRoster from '../models/OmrRoster.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { parseOmrRoster } from '../services/omrRoster.js';
import { normalizeOmrState } from '../services/omrRanking.js';
import { assertRosterVersion, assertRosterRevision, rosterRevision, clearOmrRosterNameCopies, rosterError, validateRosterStudents } from '../services/omrRosterManagement.js';

function authorize(req) {
  if (req.user?.role !== 'super-admin') throw rosterError('Super Admin access required.', 403);
}
function fail(res, error) {
  const conflict = error.name === 'VersionError' || error.code === 11000;
  return res.status(conflict ? 409 : error.status || 500).json({ message: conflict
    ? 'This list changed in another login. Reload it before saving or deleting.'
    : error.status ? error.message : 'Could not manage the uploaded list. Please retry.' });
}
async function load(req) {
  authorize(req);
  if (!mongoose.isValidObjectId(req.params.schoolAdminId)) throw rosterError('Valid school id required.');
  const roster = await OmrRoster.findOne({ schoolAdminId: req.params.schoolAdminId });
  if (!roster) throw rosterError('Uploaded list not found. It may have been deleted.', 404);
  return roster;
}
async function describe(rows) {
  const ids = [...new Set(rows.flatMap(row => [row.schoolAdminId, row.uploadedBy || row.updatedBy, row.updatedBy]).filter(Boolean).map(String))];
  const [users, teachers] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('fullName username schoolName schoolCode role').lean(),
    Teacher.find({ _id: { $in: ids } }).select('fullName username').lean(),
  ]);
  const people = new Map([...users, ...teachers].map(row => [String(row._id), row]));
  return rows.map(row => {
    const school = people.get(String(row.schoolAdminId));
    const uploader = people.get(String(row.uploadedBy || row.updatedBy));
    const editor = people.get(String(row.updatedBy));
    return { schoolAdminId: String(row.schoolAdminId), schoolName: row.schoolName || school?.schoolName || school?.fullName || 'School',
      linkedSchoolName: school?.schoolName || school?.fullName || 'School', schoolCode: school?.schoolCode || '',
      state: row.state || '', sourceFileName: row.sourceFileName || '',
      uploadedByName: uploader?.fullName || uploader?.username || 'Unknown',
      updatedByName: editor?.fullName || editor?.username || 'Unknown',
      uploadedAt: row.uploadedAt || row.createdAt, updatedAt: row.updatedAt, version: row.__v || 0, revision: rosterRevision(row),
      count: row.count ?? row.students?.length ?? 0, ...(row.students ? { students: row.students } : {}) };
  });
}

export async function listSuperAdminOmrRosters(req, res) {
  try {
    authorize(req);
    const rows = await OmrRoster.aggregate([
      { $sort: { updatedAt: -1, _id: 1 } },
      { $project: { schoolAdminId: 1, schoolName: 1, state: 1, sourceFileName: 1, uploadedBy: 1, updatedBy: 1,
        uploadedAt: 1, createdAt: 1, updatedAt: 1, __v: 1, count: { $size: { $ifNull: ['$students', []] } } } },
    ]);
    return res.json({ data: await describe(rows) });
  } catch (error) { return fail(res, error); }
}
export async function getSuperAdminOmrRoster(req, res) {
  try { return res.json({ data: (await describe([await load(req)]))[0] }); }
  catch (error) { return fail(res, error); }
}
async function save(req, res, roster, parsed, fileName) {
  assertRosterVersion(roster, req.body?.version);
  assertRosterRevision(roster, req.body?.revision);
  const students = validateRosterStudents(parsed.students);
  const schoolName = String(parsed.schoolName ?? roster.schoolName).trim();
  const state = normalizeOmrState(req.body?.state || parsed.state || roster.state);
  if (!state || state.length > 80) throw rosterError('Enter a valid school state for state rankings.');
  if (schoolName.length > 200) throw rosterError('School name is too long.');
  const details = (await describe([roster]))[0];
  await clearOmrRosterNameCopies(roster.schoolAdminId, roster.students);
  if (!roster.uploadedBy) roster.uploadedBy = roster.updatedBy;
  roster.students = students;
  roster.schoolName = schoolName;
  roster.state = state;
  roster.updatedBy = req.user.id || req.user._id || req.user.userId;
  // Preserve the teacher upload attribution when a Super Admin edits its data.
  if (fileName) roster.sourceFileName = String(fileName).slice(0, 255);
  await roster.save();
  return res.json({ data: { ...details, schoolName, state, students, count: students.length,
    sourceFileName: roster.sourceFileName || '', updatedAt: roster.updatedAt, version: roster.__v || 0, revision: rosterRevision(roster),
    updatedByName: req.user.fullName || req.user.username || 'Super Admin' } });
}
export async function updateSuperAdminOmrRoster(req, res) {
  try {
    const roster = await load(req);
    return await save(req, res, roster, req.body || {});
  } catch (error) { return fail(res, error); }
}
export async function importSuperAdminOmrRoster(req, res) {
  try {
    const roster = await load(req);
    if (!req.file?.buffer) throw rosterError('Choose an Excel or CSV student list.');
    const parsed = parseOmrRoster(req.file.buffer);
    if (req.body?.preview === 'true') return res.json({ data: {
      ...(await describe([roster]))[0], schoolName: parsed.schoolName || roster.schoolName,
      state: parsed.state || roster.state, count: parsed.students.length, students: parsed.students.slice(0, 20),
    } });
    return await save(req, res, roster, { ...parsed, schoolName: parsed.schoolName || roster.schoolName }, req.file.originalname);
  } catch (error) { return fail(res, error); }
}
export async function deleteSuperAdminOmrRoster(req, res) {
  try {
    const roster = await load(req);
    assertRosterVersion(roster, req.body?.version);
    assertRosterRevision(roster, req.body?.revision);
    await clearOmrRosterNameCopies(roster.schoolAdminId, roster.students);
    const deleted = await OmrRoster.deleteOne({ _id: roster._id, __v: roster.__v || 0 });
    if (!deleted.deletedCount) throw rosterError('This list changed in another login. Reload it before deleting.', 409);
    return res.json({ data: { schoolAdminId: String(roster.schoolAdminId), deleted: true } });
  } catch (error) { return fail(res, error); }
}
