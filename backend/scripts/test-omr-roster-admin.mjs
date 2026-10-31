import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import XLSX from 'xlsx';
import OmrRoster from '../models/OmrRoster.js';
import OmrSheetResult from '../models/OmrSheetResult.js';
import OmrScanJob from '../models/OmrScanJob.js';
import OmrAssessment from '../models/OmrAssessment.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import * as handlers from '../controllers/omrRosterAdminController.js';
import { parseOmrRoster, matchRosterStudent, hydrateOmrStudentNames, findOmrStudent } from '../services/omrRoster.js';
import { assertRosterVersion, assertRosterRevision, rosterRevision, clearOmrRosterNameCopies } from '../services/omrRosterManagement.js';
import { normalizeOmrState } from '../services/omrRanking.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const scratchRoot = path.join(root, 'tmp');
const scratch = await fs.mkdtemp(path.join(scratchRoot, 'roster-admin-test-'));
const binary = process.env.OMR_TEST_MONGOD || path.join(scratchRoot, 'omr-integration/mongodb-binaries/mongod-x64-win32-8.2.6.exe');
const require = createRequire(import.meta.url);
const ts = require('../../mobile/node_modules/typescript');
let mongod, server, mongoLog = '';
const ids = Object.fromEntries(['schoolA', 'schoolB', 'teacherA', 'teacherB', 'superAdmin', 'assessment', 'account'].map(key => [key, new mongoose.Types.ObjectId()]));
const student = (roll, name, cls = '6', section = 'A') => ({ rollNumber: roll, studentName: name, classNumber: cls, section, programme: 'Risers+' });
const studentsA = [student('001', 'Uploaded One'), student('002', 'Uploaded Two')];
function workbook(students) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Roll Number', 'Student Name', 'Class', 'Section', 'Programme'],
    ...students.map(row => [row.rollNumber, row.studentName, row.classNumber, row.section, row.programme]),
  ]), 'Students');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
}
try {
  await fs.access(binary);
  const portProbe = net.createServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  const port = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  mongod = spawn(binary, ['--dbpath', scratch, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  mongod.stdout.on('data', value => { mongoLog = (mongoLog + value).slice(-5000); });
  mongod.stderr.on('data', value => { mongoLog = (mongoLog + value).slice(-5000); });
  let connected = false, connectionError;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { await mongoose.connect(`mongodb://127.0.0.1:${port}/roster_admin_isolated_test`, { serverSelectionTimeoutMS: 500, autoIndex: false }); connected = true; break; }
    catch (error) { connectionError = error; if (mongod.exitCode !== null) throw new Error(mongoLog); }
  }
  assert(connected, `Test MongoDB connection failed: ${connectionError?.message}`);
  await Promise.all([OmrRoster.createIndexes(), User.collection.createIndex({ username: 1 }, { unique: true }),
    Teacher.collection.createIndex({ username: 1 }, { unique: true })]);
  await User.collection.insertMany([
    { _id: ids.schoolA, username: 'school-a', email: 'a@example.test', role: 'admin', fullName: 'School A', schoolName: 'School A', schoolCode: 'A' },
    { _id: ids.schoolB, username: 'school-b', email: 'b@example.test', role: 'admin', fullName: 'School B', schoolName: 'School B', schoolCode: 'B' },
    { _id: ids.superAdmin, username: 'super-admin', email: 'sa@example.test', role: 'super-admin', fullName: 'Super Admin' },
    { _id: ids.account, username: 'account-student', email: 'student@example.test', role: 'student', assignedAdmin: ids.schoolA, fullName: 'Account Student', rollNumber: '004', classNumber: '6' },
  ]);
  await Teacher.collection.insertMany([
    { _id: ids.teacherA, username: 'teacher-a', fullName: 'Teacher A', adminId: ids.schoolA },
    { _id: ids.teacherB, username: 'teacher-b', fullName: 'Teacher B', adminId: ids.schoolB },
  ]);
  await OmrAssessment.collection.insertOne({ _id: ids.assessment, classNumber: '6' });

  // Run the actual teacher handlers without starting unrelated scanner workers.
  const source = await fs.readFile(new URL('../controllers/omrController.js', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('controller.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const functions = ast.statements.filter(node => ts.isFunctionDeclaration(node) && ['getTeacherOmrRoster', 'importTeacherOmrRoster'].includes(node.name?.text))
    .map(node => node.getText(ast).replace(/^export /, '')).join('\n');
  const context = { OmrRoster, OmrSheetResult, parseOmrRoster, matchRosterStudent, normalizeOmrState,
    assertRosterVersion, assertRosterRevision, rosterRevision, clearOmrRosterNameCopies, console,
    resolveSchoolAdminIdForTeacher: async user => user.schoolAdminId,
    resolveSchoolProfiles: async () => new Map([[String(ids.schoolA), { schoolName: 'School A', state: 'TELANGANA' }], [String(ids.schoolB), { schoolName: 'School B', state: 'TELANGANA' }]]),
  };
  vm.createContext(context); vm.runInContext(functions, context);
  const app = express(); app.use(express.json());
  app.use((req, res, next) => {
    const role = req.get('x-test-role') || 'super-admin';
    req.user = { role, id: role === 'teacher' ? String(ids.teacherA) : String(ids.superAdmin), fullName: 'Super Admin', schoolAdminId: ids.schoolA };
    next();
  });
  const upload = multer({ storage: multer.memoryStorage() }).single('file');
  app.get('/rosters', handlers.listSuperAdminOmrRosters);
  app.get('/rosters/:schoolAdminId', handlers.getSuperAdminOmrRoster);
  app.put('/rosters/:schoolAdminId', handlers.updateSuperAdminOmrRoster);
  app.delete('/rosters/:schoolAdminId', handlers.deleteSuperAdminOmrRoster);
  app.post('/rosters/:schoolAdminId/import', upload, handlers.importSuperAdminOmrRoster);
  app.get('/teacher/roster', context.getTeacherOmrRoster);
  app.post('/teacher/roster', upload, context.importTeacherOmrRoster);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route, method = 'GET', body, role = 'super-admin') {
    const response = await fetch(`${base}${route}`, { method, headers: { 'x-test-role': role, ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
    return { status: response.status, ...await response.json() };
  }
  function form(students, preview = false, version, revision) {
    const data = new FormData(); data.append('file', new Blob([workbook(students)]), 'students.xlsx');
    data.append('preview', String(preview)); data.append('state', 'Telangana');
    if (version !== undefined) data.append('version', String(version));
    if (revision !== undefined) data.append('revision', revision);
    return data;
  }
  let response = await request('/teacher/roster', 'POST', form(studentsA), 'teacher');
  assert.equal(response.status, 200);
  await OmrRoster.create({ schoolAdminId: ids.schoolB, schoolName: 'School B', state: 'TELANGANA', students: [student('001', 'Other School')], updatedBy: ids.teacherB });
  const schoolBSnapshot = JSON.stringify(await OmrRoster.findOne({ schoolAdminId: ids.schoolB }).lean());
  const a = `/rosters/${ids.schoolA}`;
  for (const role of ['teacher', 'admin', 'student']) {
    for (const [route, method, body] of [['/rosters', 'GET'], [a, 'GET'], [a, 'PUT', {}], [a, 'DELETE', {}], [`${a}/import`, 'POST', form(studentsA)]]) {
      assert.equal((await request(route, method, body, role)).status, 403);
    }
  }
  assert.equal((await request('/rosters/invalid')).status, 400);
  assert.equal((await request(`/rosters/${new mongoose.Types.ObjectId()}`)).status, 404);
  const listed = (await request('/rosters')).data;
  assert.equal(listed.length, 2);
  assert.equal(listed.find(row => row.schoolAdminId === String(ids.schoolA)).uploadedByName, 'Teacher A');
  assert.equal(listed.find(row => row.schoolAdminId === String(ids.schoolA)).sourceFileName, 'students.xlsx');
  assert(listed.every(row => !('students' in row)), 'summary must not load all student arrays');
  let details = (await request(a)).data;
  assert.deepEqual(details.students, studentsA);
  const staleInitial = structuredClone(details);
  const resultRows = await OmrSheetResult.create([
    { schoolAdminId: ids.schoolA, assessmentId: ids.assessment, ...studentsA[0], imageUrl: 'test://one', marksObtained: 87 },
    { schoolAdminId: ids.schoolA, assessmentId: ids.assessment, ...studentsA[1], imageUrl: 'test://two', marksObtained: 75 },
    { schoolAdminId: ids.schoolA, assessmentId: ids.assessment, ...student('003', 'Manual Student'), studentNameSource: 'manual', imageUrl: 'test://manual' },
    { schoolAdminId: ids.schoolA, assessmentId: ids.assessment, ...student('004', 'Account Student'), studentNameSource: 'account', studentId: ids.account, imageUrl: 'test://account' },
    { schoolAdminId: ids.schoolB, assessmentId: ids.assessment, ...student('001', 'Other School'), imageUrl: 'test://other' },
  ]);
  const job = await OmrScanJob.create({ owner: String(ids.teacherA), sessionId: 'test', captureId: 'legacy', state: 'COMPLETED',
    input: { body: { assessmentId: String(ids.assessment), section: 'A' } }, result: { rollNumber: '001', studentName: 'Uploaded One', studentFound: true } });
  const foreignJob = await OmrScanJob.create({ owner: String(ids.teacherA), sessionId: 'test', captureId: 'prior-school', state: 'COMPLETED',
    result: { schoolAdminId: String(ids.schoolB), classNumber: '6', section: 'A', rollNumber: '001', studentName: 'Other School', studentNameSource: 'roster' } });
  response = await request(a, 'PUT', { ...details, students: [studentsA[0], studentsA[0]] });
  assert.equal(response.status, 400);
  assert.deepEqual((await request(a)).data.students, studentsA);
  response = await request(a, 'PUT', { ...details, students: [] }); assert.equal(response.status, 400);
  const preview = await request(`${a}/import`, 'POST', form([student('009', 'Preview only')], true));
  assert.equal(preview.status, 200);
  assert.deepEqual((await request(a)).data.students, studentsA);

  const oldBulkWrite = OmrScanJob.bulkWrite;
  OmrScanJob.bulkWrite = async () => { throw new Error('Simulated cleanup failure'); };
  try { assert.equal((await request(a, 'DELETE', details)).status, 500); }
  finally { OmrScanJob.bulkWrite = oldBulkWrite; }
  assert.deepEqual((await request(a)).data.students, studentsA, 'cleanup failure must keep the list');
  const afterFailedDelete = await hydrateOmrStudentNames(await OmrSheetResult.find({ schoolAdminId: ids.schoolA }).lean());
  assert.equal(afterFailedDelete.find(row => row.rollNumber === '001').studentName, 'Uploaded One');

  response = await request(a, 'PUT', { ...details, students: [student('001', 'Corrected Name')] });
  assert.equal(response.status, 200); details = response.data;
  assert.equal(details.uploadedByName, 'Teacher A'); assert.equal(details.updatedByName, 'Super Admin');
  assert.deepEqual((await request('/teacher/roster', 'GET', undefined, 'teacher')).data.students, [student('001', 'Corrected Name')]);
  const liveResults = await hydrateOmrStudentNames(await OmrSheetResult.find({ schoolAdminId: ids.schoolA }).lean());
  assert.equal(liveResults.find(row => row.rollNumber === '001').studentName, 'Corrected Name');
  assert.equal(liveResults.find(row => row.rollNumber === '002').studentName, undefined);
  assert.equal(liveResults.find(row => row.rollNumber === '003').studentName, 'Manual Student');
  const storedJob = await OmrScanJob.findById(job._id).lean();
  assert.equal(storedJob.result.studentName, undefined);
  await hydrateOmrStudentNames([storedJob.result]); assert.equal(storedJob.result.studentName, 'Corrected Name');
  assert.equal((await request(a, 'DELETE', staleInitial)).status, 409);
  assert.equal((await request(a, 'PUT', staleInitial)).status, 409);
  assert.equal((await request('/teacher/roster', 'POST', form(studentsA, false, staleInitial.version, staleInitial.revision), 'teacher')).status, 409);

  const many = [student('001', 'Latest Name'), ...Array.from({ length: 24 }, (_, index) => student(String(index + 100), `Student ${index}`))];
  response = await request(`${a}/import`, 'POST', form(many, true));
  assert.equal(response.data.students.length, 20); assert.equal(response.data.count, 25);
  response = await request(`${a}/import`, 'POST', form(many, false, details.version, details.revision));
  assert.equal(response.status, 200); details = response.data;
  assert.equal(details.students.length, 25); assert.equal(details.count, 25);
  assert.equal((await request(a)).data.uploadedByName, 'Teacher A');
  response = await request(a, 'DELETE', details); assert.equal(response.status, 200);
  assert.equal((await request(a)).status, 404);
  assert.equal((await request('/rosters')).data.length, 1);
  assert.deepEqual((await request('/teacher/roster', 'GET', undefined, 'teacher')).data.students, []);
  assert.equal(await findOmrStudent(ids.schoolA, '001', '6', 'A'), null);
  assert.equal((await findOmrStudent(ids.schoolA, '004', '6')).fullName, 'Account Student');
  const deletedResults = await hydrateOmrStudentNames(await OmrSheetResult.find({ schoolAdminId: ids.schoolA }).lean());
  assert.equal(deletedResults.find(row => row.rollNumber === '001').studentName, undefined);
  assert.equal(deletedResults.find(row => row.rollNumber === '001').studentFound, false);
  assert.equal(deletedResults.find(row => row.rollNumber === '001').marksObtained, 87);
  assert.equal(deletedResults.find(row => row.rollNumber === '004').studentName, 'Account Student');
  assert.equal((await OmrScanJob.findById(job._id).lean()).result.studentName, undefined);
  assert.equal(await OmrSheetResult.countDocuments(), resultRows.length, 'marks/results must remain');
  assert.equal(JSON.stringify(await OmrRoster.findOne({ schoolAdminId: ids.schoolB }).lean()), schoolBSnapshot);
  assert.equal((await OmrSheetResult.findOne({ schoolAdminId: ids.schoolB }).lean()).studentName, 'Other School');
  assert.equal((await OmrScanJob.findById(foreignJob._id).lean()).result.studentName, 'Other School', 'a teacher’s job for another school must remain unchanged');

  // A deleted-and-recreated list must not accept an old revision, even at version 0.
  assert.equal((await request('/teacher/roster', 'POST', form(studentsA), 'teacher')).status, 200);
  assert.equal((await request(a, 'PUT', staleInitial)).status, 409);
  assert.equal((await request(a, 'DELETE', staleInitial)).status, 409);
  const teacherCurrent = (await request('/teacher/roster', 'GET', undefined, 'teacher')).data;
  await OmrSheetResult.updateOne({ _id: resultRows[1]._id }, { $set: { studentName: 'Uploaded Two' }, $unset: { studentNameSource: 1 } });
  assert.equal((await request('/teacher/roster', 'POST', form([student('001', 'Teacher Replacement')], false,
    teacherCurrent.version, teacherCurrent.revision), 'teacher')).status, 200);
  const replacedResults = await hydrateOmrStudentNames(await OmrSheetResult.find({ schoolAdminId: ids.schoolA }).lean());
  assert.equal(replacedResults.find(row => row.rollNumber === '001').studentName, 'Teacher Replacement');
  assert.equal(replacedResults.find(row => row.rollNumber === '002').studentName, undefined);
  assert.equal((await OmrSheetResult.findById(resultRows[1]._id).lean()).studentName, undefined);
  console.log('PASS real MongoDB + HTTP: permissions, cross-school lists, teacher attribution, view/edit/replace, validation, stale revisions, failure preservation, deletion across teacher/results/scan jobs, and school/account/marks isolation');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongod && mongod.exitCode === null) {
    const exited = new Promise(resolve => mongod.once('exit', resolve)); mongod.kill(); await exited;
  }
  const relative = path.relative(scratchRoot, scratch);
  assert(!relative.startsWith('..') && !path.isAbsolute(relative) && relative.startsWith('roster-admin-test-'));
  await fs.rm(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
