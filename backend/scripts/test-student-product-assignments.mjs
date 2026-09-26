import assert from 'node:assert/strict';
import { test, afterEach, mock } from 'node:test';
import User from '../models/User.js';
import School from '../models/School.js';
import Content from '../models/Content.js';
import { invalidateProductAssignmentsCache } from '../services/productLicenseService.js';
import { studentAssignmentRows, intersectStudentAssignments, getStudentProductAssignments, validateStudentProductAssignments, studentContentMatchesAssignments } from '../services/studentAssignments.js';
import { studentCanAccessContentRow } from '../utils/studentAssignedContent.js';
import { updateStudent } from '../controllers/adminController.js';
import { requireStudentAssignedContent } from '../middleware/studentProductAccess.js';

const slot = (classNumber = '7', subjects = ['Maths']) => ({ classNumber, subjects });
const assignment = (productCode = 'PRODUCT_A', slots = [slot()]) => ({ productCode, classLicenses: slots });
const schoolRows = [assignment('PRODUCT_A', [{ ...slot('7', ['Maths', 'Science']), maxStrength: 30 }]), assignment('PRODUCT_B', [{ ...slot(), maxStrength: 30 }])];
const student = { _id: '507f1f77bcf86cd799439011', assignedAdmin: '507f1f77bcf86cd799439012', role: 'student', classNumber: '7', licensedProductCode: 'PRODUCT_A', studentProductAssignments: [assignment()] };
const content = (productCode = 'PRODUCT_A', classNumber = '7', name = 'Maths') => ({ _id: '507f1f77bcf86cd799439013', isActive: true, productCode, classNumber, subject: { name, productCode, classNumber } });
const query = (data) => ({ select() { return this; }, populate() { return this; }, lean: async () => data });
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } });
function mockSchool() {
  mock.method(User, 'findById', (id) => query(String(id) === student._id ? student : { productAssignments: schoolRows, productCodes: [] }));
  mock.method(School, 'findOne', () => query(null));
}
afterEach(() => { mock.restoreAll(); invalidateProductAssignmentsCache(); });

test('legacy enrollment preserves only the individually selected product', () => {
  assert.deepEqual(studentAssignmentRows({ licensedProductCode: 'PRODUCT_A', classNumber: '7' }), [assignment('PRODUCT_A', [slot('7', [])])]);
  assert.deepEqual(studentAssignmentRows({ classNumber: '7', primaryProductCode: 'PRODUCT_B', productCodes: ['PRODUCT_B'] }), []);
  assert.deepEqual(studentAssignmentRows({ licensedProductCode: 'PRODUCT_A' }), []);
});

test('an explicitly empty assignment list overrides legacy enrollment', () => {
  assert.deepEqual(studentAssignmentRows({ ...student, studentProductAssignments: [] }), []);
  const record = new User({ studentProductAssignments: [] });
  assert.deepEqual(record.toObject().studentProductAssignments, []);
  assert.equal(new User().studentProductAssignments, undefined);
});

test('school license intersection never adds another product, class, or subject', () => {
  const actual = intersectStudentAssignments([assignment('PRODUCT_A', [slot('7', ['Maths', 'English']), slot('8')]), assignment('UNLICENSED')], schoolRows);
  assert.deepEqual(actual, [assignment()]);
  assert.deepEqual(intersectStudentAssignments([assignment('PRODUCT_A', [slot('7', ['English'])])], schoolRows), []);
  assert.deepEqual(intersectStudentAssignments([assignment()], []), []);
});

test('catalog aliases are the same product; different products remain denied', () => {
  const scope = [assignment('IIT_WINNERS')];
  assert.equal(studentContentMatchesAssignments(content('WINNERS'), scope), true);
  assert.equal(studentContentMatchesAssignments(content('RISERS'), scope), false);
});

test('product, class/level, and subject are enforced together', () => {
  const scope = [assignment(), assignment('LEVEL_PRODUCT', [slot('2', ['Speaking'])])];
  assert.equal(studentContentMatchesAssignments(content(), scope), true);
  assert.equal(studentContentMatchesAssignments(content('PRODUCT_B'), scope), false);
  assert.equal(studentContentMatchesAssignments(content('PRODUCT_A', '8'), scope), false);
  assert.equal(studentContentMatchesAssignments(content('PRODUCT_A', '7', 'Science'), scope), false);
  assert.equal(studentContentMatchesAssignments(content('LEVEL_PRODUCT', '2', 'Speaking'), scope), true);
  assert.equal(studentContentMatchesAssignments({ classNumber: '7' }, scope), false);
  assert.equal(studentContentMatchesAssignments(content(), []), false);
});

test('folder content requires the assigned product, class and subject branch', () => {
  const folders = [
    { _id: 'class', name: 'Class 7', productCode: 'PRODUCT_A' },
    { _id: 'maths', name: 'Maths', productCode: 'PRODUCT_A', parentFolderId: 'class' },
    { _id: 'science', name: 'Science', productCode: 'PRODUCT_A', parentFolderId: 'class' },
    { _id: 'other', name: 'Maths', productCode: 'PRODUCT_B', parentFolderId: 'class' },
  ];
  const row = { productCode: 'PRODUCT_A', pathTopicFolderId: 'maths' };
  assert.equal(studentCanAccessContentRow(row, [assignment()], folders), true);
  for (const pathTopicFolderId of ['science', 'class', 'other', 'missing']) {
    assert.equal(studentCanAccessContentRow({ ...row, pathTopicFolderId }, [assignment()], folders), false);
  }
});

test('resolving student access uses explicit assignments rather than all school licenses', async () => {
  mockSchool();
  assert.deepEqual(await getStudentProductAssignments(student), [assignment()]);
  assert.deepEqual(await getStudentProductAssignments({ ...student, studentProductAssignments: [] }), []);
});

test('validation accepts multiple licensed products and rejects invalid selections', async () => {
  mockSchool();
  assert.equal((await validateStudentProductAssignments(student.assignedAdmin, [assignment(), assignment('PRODUCT_B')])).length, 2);
  for (const raw of [null, [{}], [assignment('OTHER')], [assignment('PRODUCT_A', [slot('8')])], [assignment('PRODUCT_A', [slot('7', ['English'])])], [assignment(), assignment()], [assignment('PRODUCT_A', [slot('7', [])])]]) {
    await assert.rejects(validateStudentProductAssignments(student.assignedAdmin, raw), { status: 400 });
  }
  assert.deepEqual(await validateStudentProductAssignments(student.assignedAdmin, []), []);
});

test('student update stores assignments with the school ownership filter and supports revocation', async () => {
  mockSchool();
  mock.method(User, 'findOne', () => query(student));
  let saved;
  mock.method(User, 'findOneAndUpdate', (filter, update) => {
    assert.equal(filter.assignedAdmin, student.assignedAdmin);
    saved = update;
    return { select: async () => ({ ...student, ...update }) };
  });
  for (const productAssignments of [[assignment('PRODUCT_B')], []]) {
    const res = response();
    await updateStudent({ params: { id: student._id }, adminId: student.assignedAdmin, body: { fullName: 'Student', productAssignments } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.deepEqual(saved.studentProductAssignments, productAssignments);
  }
});

test('invalid assignments fail before a student update is written', async () => {
  mockSchool();
  mock.method(User, 'findOne', () => query(student));
  const write = mock.method(User, 'findOneAndUpdate', () => { throw Error('must not write'); });
  const res = response();
  await updateStudent({ params: { id: student._id }, adminId: student.assignedAdmin, body: { productAssignments: [assignment('OTHER')] } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(write.mock.callCount(), 0);
});

test('direct content requests reject unassigned products and permit assigned content', async () => {
  mockSchool();
  let row = content('PRODUCT_B');
  mock.method(Content, 'find', () => query([row]));
  const req = { user: { role: 'student' }, userId: student._id, path: '/ott/stream/request', body: { contentId: row._id } };
  let nextCount = 0;
  let res = response();
  await requireStudentAssignedContent(req, res, (err) => { assert.ifError(err); nextCount++; });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCount, 0);
  row = content(); res = response();
  await requireStudentAssignedContent(req, res, (err) => { assert.ifError(err); nextCount++; });
  assert.equal(nextCount, 1);
});
