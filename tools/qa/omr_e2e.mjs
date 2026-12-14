// Production QA: OMR end to end on the local backend + QA database, as the apps do it.
// Missing-roll scan -> NEEDS_REVIEW with answers kept -> refresh -> retry -> submit refused without a roll ->
// submit with the corrected roll -> server grade vs an independent calculation -> duplicate refused.
// Creates one clearly named QA paper for the Srichatibay QA school and deletes it at the end.
// Usage: node tools/qa/omr_e2e.mjs <out_dir> <sheet.jpg> <reference.json>   (env: QA_* logins)
import fs from 'node:fs';
import path from 'node:path';

const [out, sheetPath, refPath] = process.argv.slice(2);
const base = process.env.QA_API || 'http://localhost:5000';
const ref = JSON.parse(fs.readFileSync(refPath, 'utf8'));
const refAns = (q) => { const v = Array.isArray(ref.answers) ? ref.answers[q - 1] : ref.answers[String(q)]; return Array.isArray(v) ? v : [v]; };
const KEY = (q) => 'ABCD'[(q * 7) % 4];                       // fixed QA key, recorded in the log
const log = { steps: [], key: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [i + 1, KEY(i + 1)])) };
const step = (name, ok, detail) => { log.steps.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '|', detail); };
const login = async (u, p) => (await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) })).json());
const call = async (method, p, token, body, isForm) => {
  const r = await fetch(base + p, { method, headers: { Authorization: `Bearer ${token}`, ...(isForm || !body ? {} : { 'Content-Type': 'application/json' }) }, body: isForm ? body : body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch { /* non-JSON reply recorded as {} */ }
  return [r.status, j];
};
const sa = (await login(process.env.QA_SUPERADMIN_ID, process.env.QA_SUPERADMIN_PASSWORD)).token;
const schoolLogin = await login(process.env.QA_SRI_ADMIN_ID, process.env.QA_SRI_ADMIN_PASSWORD);
const teacher = (await login('sri_teacher10', process.env.QA_SRI_PEOPLE_PASSWORD)).token;
const schoolAdminId = schoolLogin.user.id || schoolLogin.user._id;

const paper = { name: 'QA E2E 14 Dec (test only, delete me)', productCode: 'MATH_WORKBOOK_G6', classNumber: '6', subject: 'Mathematics',
  totalQuestions: 80, totalMarks: 80, program: 'Risers+', testName: 'OT-1', examName: 'OT-1', rollNumberLength: 2, rollNumberAlignment: 'right',
  targetSchoolAdminIds: [schoolAdminId], publish: true, status: 'published' };

let [s, j] = await call('POST', '/api/super-admin/omr/assessments', sa, paper);
step('publish without an answer key is refused (NEW-OMR-02)', s === 400 && j.code === 'ANSWER_KEY_INCOMPLETE', `HTTP ${s} ${j.code || ''} ${j.message || ''}`);
if (s === 201) await call('DELETE', `/api/super-admin/omr/assessments/${j.data.id || j.data._id}`, sa);

[s, j] = await call('POST', '/api/super-admin/omr/assessments', sa, { ...paper,
  questions: Array.from({ length: 80 }, (_, i) => ({ number: i + 1, correctAnswers: [KEY(i + 1)], marks: 1, negativeMarks: 0 })) });
const paperId = j.data?.id || j.data?._id;
step('QA paper with a full key is published', s === 201 && !!paperId, `HTTP ${s}`);
try {
  [s, j] = await call('GET', '/api/teacher/omr/assessments', teacher);
  step('teacher sees the paper', (j.data || []).some((a) => (a.id || a._id) === paperId), `HTTP ${s}, ${(j.data || []).length} paper(s)`);

  const form = new FormData();
  form.append('sessionId', 'qa-e2e'); form.append('captureId', `roll-missing-${Date.now()}`); form.append('assessmentId', paperId);
  form.append('sheet', new Blob([fs.readFileSync(sheetPath)], { type: 'image/jpeg' }), path.basename(sheetPath));
  [s, j] = await call('POST', '/api/teacher/omr/jobs', teacher, form, true);
  const jobId = j.data?.id;
  step('scan accepted as a background job', s === 202 && !!jobId, `HTTP ${s}`);
  const waitJob = async () => {
    for (let n = 0; n < 240; n++) {
      const [, l] = await call('GET', '/api/teacher/omr/jobs?sessionId=qa-e2e', teacher);
      const row = (l.data || []).find((x) => x.id === jobId);
      if (row && ['COMPLETED', 'NEEDS_REVIEW', 'FAILED'].includes(row.state)) return row;
      await new Promise((r) => setTimeout(r, 500));
    }
    return null;
  };
  const first = await waitJob();
  const answersOf = (row) => JSON.stringify(row?.result?.answers || {});
  const answered = (row) => Object.values(row?.result?.answers || {}).filter((v) => v && v.length).length;
  step('missing roll -> NEEDS_REVIEW with answers and flags kept', first?.state === 'NEEDS_REVIEW' && first.result?.rollNumberComplete === false && answered(first) >= 78,
    `state ${first?.state}, roll "${first?.result?.rollNumber}", complete ${first?.result?.rollNumberComplete}, answered ${answered(first)}, multi ${JSON.stringify(first?.result?.multiMarkedQuestions)}, uncertain ${JSON.stringify(first?.result?.uncertain)}`);

  const [, again] = await call('GET', '/api/teacher/omr/jobs?sessionId=qa-e2e', teacher);
  const refreshed = (again.data || []).find((x) => x.id === jobId);
  step('queue refresh keeps the same answers and flags', answersOf(refreshed) === answersOf(first) && refreshed?.state === 'NEEDS_REVIEW', `state ${refreshed?.state}`);

  [s, j] = await call('POST', `/api/teacher/omr/jobs/${jobId}/retry`, teacher);
  const retried = s === 200 ? await waitJob() : null;
  step('retry re-reads the kept photo; answers survive (NEW-OMR-01)', s === 200 && retried?.state === 'NEEDS_REVIEW' && answersOf(retried) === answersOf(first),
    `retry HTTP ${s}${j.message ? ` "${j.message}"` : ''}, then ${retried?.state}`);

  // Teacher review: confirm the true answers (resolving the two flagged doubles) and the roll.
  const reviewed = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [String(i + 1), refAns(i + 1)]));
  const submit = (roll) => call('POST', `/api/teacher/omr/assessments/${paperId}/sheets`, teacher, {
    rollNumbers: [roll], answersList: [reviewed], correctedImageUrls: [first?.result?.correctedImageUrl],
    programsList: [first?.result?.program || 'Risers+'], testNamesList: [first?.result?.testName || 'OT-1'], classNumber: '6' });
  [s, j] = await submit('');
  step('submit without a roll is refused', s === 400, `HTTP ${s} "${j.message || ''}"`);
  [s, j] = await submit('10');
  const sheet = j.data?.sheets?.[0];
  const expected = Array.from({ length: 80 }, (_, i) => i + 1).filter((q) => refAns(q).length === 1 && refAns(q)[0] === KEY(q)).length;
  step('submit with the confirmed roll; grade matches an independent calculation', s === 201 && sheet && Number(sheet.marksObtained) === expected,
    `HTTP ${s}, roll ${sheet?.rollNumber}, server ${sheet?.marksObtained}/${sheet?.totalMarks} (${sheet?.percentage}%), expected ${expected}/80`);
  [s, j] = await submit('10');
  step('same roll again is refused as a duplicate', s === 409, `HTTP ${s} "${j.message || ''}"`);
  [s, j] = await submit('010');
  step('leading-zero form of the same roll is also a duplicate', s === 409, `HTTP ${s}`);
} finally {
  if (paperId) {
    const [ds] = await call('DELETE', `/api/super-admin/omr/assessments/${paperId}`, sa);
    step('QA paper deleted (cleanup)', ds === 200 || ds === 204, `HTTP ${ds}`);
  }
  fs.writeFileSync(path.join(out, 'omr-e2e.json'), JSON.stringify(log, null, 1));
}
