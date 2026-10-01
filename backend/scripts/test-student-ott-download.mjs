import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import http from 'node:http';
import express from 'express';
import User from '../models/User.js';
import School from '../models/School.js';
import Subject from '../models/Subject.js';
import Content from '../models/Content.js';
import OttDownload from '../models/OttDownload.js';
import ottRoutes from '../routes/ott.js';
import { invalidateProductAssignmentsCache } from '../services/productLicenseService.js';

const studentId = '507f1f77bcf86cd799439011';
const adminId = '507f1f77bcf86cd799439012';
const schoolId = '507f1f77bcf86cd799439013';
const contentId = '507f1f77bcf86cd799439014';
const subjectId = '507f1f77bcf86cd799439015';
const assignment = { productCode: 'SPELLING_BEE', classLicenses: [{ classNumber: '1', subjects: ['Spelling Bee'] }] };
const videoBytes = Buffer.from('test-video-download-bytes');
let server, baseUrl, content, subject, school, student, originRequests;

function query(value) {
  return {
    select() { return this; },
    populate() { return this; },
    lean: async () => value,
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

before(async () => {
  // Both the API and media origin are local fixtures; no application DB or CDN is used.
  const app = express();
  app.use(express.json());
  app.get('/fixture.mp4', (req, res) => {
    originRequests++;
    res.set('Content-Type', 'video/mp4');
    if (req.headers.range === 'bytes=4-') {
      res.status(206).set('Content-Range', `bytes 4-${videoBytes.length - 1}/${videoBytes.length}`).send(videoBytes.subarray(4));
    } else {
      res.send(videoBytes);
    }
  });
  app.use('/api/student/ott', (req, res, next) => { req.userId = studentId; next(); }, ottRoutes);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  originRequests = 0;
  subject = { _id: subjectId, name: 'Spelling Bee_1', classNumber: '1', productCode: 'SPELLING_BEE', isActive: true };
  content = { _id: contentId, title: 'Spelling Bee Category-1 Session-1', subject: subjectId, productCode: 'SPELLING_BEE', classNumber: '1', contentChannel: 'ott', isActive: true, fileUrl: `${baseUrl}/fixture.mp4` };
  school = { _id: schoolId, productAssignments: [assignment], ottRestrictions: { status: 'active', contentAccess: { mode: 'all' } } };
  student = { _id: studentId, role: 'student', assignedAdmin: adminId, schoolId, studentProductAssignments: [assignment] };
  mock.method(User, 'findById', (id) => query(String(id) === studentId ? student : { _id: adminId, schoolId, productAssignments: [assignment] }));
  mock.method(School, 'findById', () => query(school));
  mock.method(School, 'findOne', () => query(school));
  mock.method(Subject, 'find', () => query([subject]));
  mock.method(Content, 'findById', () => {
    // Model the actual populated/unpopulated query result so removing populate
    // reproduces the approval-success / transfer-403 regression.
    let populated = false;
    return {
      populate(field) { if (field === 'subject') populated = true; return this; },
      lean: async () => ({ ...content, subject: populated ? subject : subjectId }),
    };
  });
  mock.method(OttDownload, 'findOne', () => query({ userId: studentId, contentId, title: content.title, bytes: videoBytes.length }));
});

afterEach(() => { mock.restoreAll(); invalidateProductAssignmentsCache(); });
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); });

test('an approved student download URL actually delivers the assigned subject video', async () => {
  const approval = await fetch(`${baseUrl}/api/student/ott/downloads/request`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId }),
  });
  assert.equal(approval.status, 200);
  const { data } = await approval.json();
  const response = await fetch(`${baseUrl}${data.downloadUrl}`);
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), videoBytes);
  assert.equal(originRequests, 1);
});

test('student downloads retain byte-range support when resuming', async () => {
  const response = await fetch(`${baseUrl}/api/student/ott/downloads/serve/${contentId}`, { headers: { Range: 'bytes=4-' } });
  assert.equal(response.status, 206, await response.clone().text());
  assert.equal(response.headers.get('content-range'), `bytes 4-${videoBytes.length - 1}/${videoBytes.length}`);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), videoBytes.subarray(4));
});

for (const denied of ['subject', 'product', 'level', 'inactive', 'hidden', 'suspended', 'revoked']) {
  test(`student download still denies ${denied} content before reading media`, async () => {
    if (denied === 'subject') subject.name = 'Maths_1';
    if (denied === 'product') content.productCode = 'OTHER_PRODUCT';
    if (denied === 'level') content.classNumber = '2';
    if (denied === 'inactive') content.isActive = false;
    if (denied === 'hidden') school.ottRestrictions.contentAccess.hiddenVideos = [contentId];
    if (denied === 'suspended') school.ottRestrictions.status = 'suspended';
    if (denied === 'revoked') student.studentProductAssignments = [];
    const response = await fetch(`${baseUrl}/api/student/ott/downloads/serve/${contentId}`);
    assert.equal(response.status, 403);
    assert.equal(originRequests, 0);
  });
}
