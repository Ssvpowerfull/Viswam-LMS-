import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import XLSX from 'xlsx';
import { parseOmrRoster, matchRosterStudent, findOmrStudent, rosterStudentKey } from '../services/omrRoster.js';
import { rankOmrScopes, rankOmrSchools } from '../services/omrRanking.js';
import OmrRoster from '../models/OmrRoster.js';
import User from '../models/User.js';

const require = createRequire(import.meta.url);
const ts = require('../../mobile/node_modules/typescript');
function workbook(rows) {
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Students');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
const bytes = workbook([['SCHOOL DETAILS'], ['School Name:', '', 'Example school'], ['State:', '', 'Telangana'], [],
  ['S.No', 'Full Name of the Student', 'Class', 'Section', 'Programme', 'Roll Numbers'],
  [1, 'Example Student', '6th', 'A', 'Risers+', '0000123456']]);
const roster = parseOmrRoster(bytes);
assert.equal(roster.students[0].rollNumber, '0000123456');
assert.equal(roster.students[0].classNumber, '6');
assert.equal(roster.state, 'Telangana');
assert.equal(parseOmrRoster(Buffer.from('Roll Number,Student Name,Class\n0001,Example Student,6')).students[0].rollNumber, '0001');
assert.throws(() => parseOmrRoster(Buffer.from('Roll,Name,Class\n001,A,6\n001,B,6')), /duplicate roll/);
assert.throws(() => parseOmrRoster(Buffer.from('Roll,Name,Class,Section\n001,A,6,A\n001,B,6,A')), /duplicate roll/);
const sharedRoll = parseOmrRoster(Buffer.from('Roll,Name,Class,Section\n001,Section A Student,6,A\n001,Section B Student,6,B'));
assert.equal(sharedRoll.students.length, 2);
assert.equal(sharedRoll.students[0].section, 'A');
assert.equal(sharedRoll.students[1].section, 'B');
assert.throws(() => parseOmrRoster(Buffer.from('Roll,Name,Class\n001,,6')), /required/);
assert.throws(() => parseOmrRoster(Buffer.from('unrelated,data')), /Could not find/);
assert.equal(matchRosterStudent(roster.students, '0000123456', 'Class 6').studentName, 'Example Student');
assert.equal(matchRosterStudent(roster.students, '0000123456', 'Class 6', 'A').studentName, 'Example Student');
assert.equal(matchRosterStudent(roster.students, '0000123456', '7'), null);
assert.equal(matchRosterStudent([...roster.students, { ...roster.students[0], classNumber: '7' }], '0000123456'), null);
assert.equal(matchRosterStudent(sharedRoll.students, '001', '6', 'B').studentName, 'Section B Student');
assert.equal(matchRosterStudent(sharedRoll.students, '001', '6', 'A').studentName, 'Section A Student');
assert.equal(matchRosterStudent(sharedRoll.students, '001', '6'), null);

// Imported names take precedence; identities cannot leak from a different school/class.
const oldRosterFind = OmrRoster.findOne, oldUserFind = User.find;
OmrRoster.findOne = filter => ({ lean: async () => filter.schoolAdminId === 'school-a' ? roster : null });
User.find = filter => { assert.ok(filter.assignedAdmin); return { select: () => ({ populate: () => ({ lean: async () => [] }) }) }; };
assert.equal((await findOmrStudent('school-a', '0000123456', '6')).fullName, 'Example Student');
assert.equal((await findOmrStudent('school-a', '0000123456', '6'))._id, undefined);
assert.equal(await findOmrStudent('school-b', '0000123456', '6'), null);
OmrRoster.findOne = oldRosterFind; User.find = oldUserFind;

const ranked = rankOmrScopes([
  { id: 'a', schoolAdminId: 's1', state: 'TS', total: 90 },
  { id: 'b', schoolAdminId: 's2', state: 'Andhra Pradesh', total: 95 },
  { id: 'c', schoolAdminId: 's3', state: 'Telangana', total: 80 },
  { id: 'd', schoolAdminId: 's1', state: 'TG', total: 90 },
  { id: 'e', schoolAdminId: 's4', state: '', total: 100 },
]);
assert.deepEqual(ranked.map(r => [r.id, r.rankNational, r.rankState, r.rankSchool]),
  [['e',1,null,1], ['b',2,1,1], ['a',3,1,1], ['d',3,1,1], ['c',5,3,1]]);
assert.equal(ranked.filter(r => r.schoolAdminId === 's3')[0].rankNational, 5);
const schools = rankOmrSchools([
  { schoolAdminId:'s1', state:'TS', percentage:100 }, { schoolAdminId:'s1', state:'TS', percentage:60 },
  { schoolAdminId:'s2', state:'AP', percentage:80 }, { schoolAdminId:'s3', state:'TS', percentage:70 },
]);
assert.deepEqual(schools.map(s => [s.schoolAdminId,s.averagePercentage,s.rankNational,s.rankState]),
  [['s1',80,1,1],['s2',80,1,1],['s3',70,3,2]]);

// Execute actual handlers in isolation: preview is read-only, teachers are scoped
// by their authenticated school, and admin/student roles cannot upload.
const source = fs.readFileSync(new URL('../controllers/omrController.js', import.meta.url), 'utf8');
const ast = ts.createSourceFile('controller.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const names = new Set(['getTeacherOmrRoster', 'importTeacherOmrRoster', 'updateOmrSheetResult']);
const functions = ast.statements.filter(s => ts.isFunctionDeclaration(s) && names.has(s.name?.text))
  .map(s => s.getText(ast).replace(/^export /, '')).join('\n');
let writes = 0, backfills = [];
class MockRoster {
  constructor(value) { Object.assign(this,value); }
  static async findOne(filter) { assert.equal(filter.schoolAdminId, 'school-a'); return null; }
  async save() { writes++; }
}
const context = { parseOmrRoster, matchRosterStudent, rosterStudentKey, normalizeOmrState: v => String(v).toUpperCase(),
  OmrRoster: MockRoster, resolveSchoolAdminIdForTeacher: async () => 'school-a',
  resolveSchoolProfiles: async () => new Map([['school-a',{schoolName:'Example school',state:'TELANGANA'}]]),
  OmrSheetResult: { find: filter => { assert.equal(filter.schoolAdminId,'school-a'); return {select:()=>({lean:async()=>[
    {_id:'result',rollNumber:'0000123456',classNumber:'6'}, {_id:'wrong-class',rollNumber:'0000123456',classNumber:'7'}]})}; },
    bulkWrite: async ops => { backfills=ops; }, findById: async () => ({schoolAdminId:'school-b'}) }, console,
};
vm.createContext(context); vm.runInContext(functions,context);
const response = () => ({code:200, status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
for (const role of ['admin','student','super-admin']) {
  const res=response(); await context.importTeacherOmrRoster({user:{role},body:{},file:{buffer:bytes}},res); assert.equal(res.code,403);
}
const req={user:{role:'teacher',id:'teacher'},body:{preview:'true',schoolAdminId:'school-b'},file:{buffer:bytes}};
let res=response(); await context.importTeacherOmrRoster(req,res);
assert.equal(res.code,200); assert.equal(res.body.data.count,1); assert.equal(writes,0);
res=response(); await context.importTeacherOmrRoster({...req,body:{}},res);
assert.equal(res.code,200); assert.equal(writes,1); assert.equal(backfills.length,1);
assert.equal(backfills[0].updateOne.filter.schoolAdminId,'school-a');
assert.equal(backfills[0].updateOne.update.$set.studentName,'Example Student');
res=response(); await context.updateOmrSheetResult({user:{role:'teacher'},params:{sheetId:'foreign'},body:{}},res);
assert.equal(res.code,404);

if (process.argv[2]) {
  const supplied = parseOmrRoster(fs.readFileSync(process.argv[2]));
  assert.equal(supplied.students.length,33); assert.equal(supplied.state,'TELANGANA');
  assert.deepEqual([...new Set(supplied.students.map(s=>s.classNumber))],['6','7','8']);
  console.log('PASS supplied Lotus workbook: all 33 students, three classes, state and roll numbers');
}
console.log('PASS roster formats, leading zeros, duplicate/missing rows, school/class matching, preview/import permissions, backfill, and state/national ties');
