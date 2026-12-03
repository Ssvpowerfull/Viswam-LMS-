import { API_BASE_URL, apiFetch, resolveLargeUploadApiBaseUrl } from '@/lib/api-config';

export type OmrQuestion = {
  number: number;
  subject?: string;
  correctAnswers: string[];
  marks: number;
  negativeMarks?: number;
};

/** Fixed "Program" bubble labels printed on the physical sheet — keep in sync with
 * backend/scripts/omr/omr_template.json and omrScanService.OMR_PROGRAM_LABELS. */
export const OMR_PROGRAM_LABELS = ['Eduapt', 'Risers+', 'Winners+', 'Prime+', 'Risers 1.0', 'Winners 1.0'] as const;
/** Fixed "Test Name" bubble labels printed on the physical sheet. */
export const OMR_TEST_NAME_LABELS = ['OT-1', 'OT-2', 'OT-3', 'OT-4', 'COT-1', 'COT-2', 'GT-1'] as const;

/** CBA exams. The physical sheet stays the IIT format; these are the two CBA papers. */
export const CBA_EXAM_NAMES = ['Mid-Term', 'Final Term'] as const;

export function isCbaOmrProgramme(productCode?: string | null, productName?: string | null): boolean {
  const code = String(productCode || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
  const name = String(productName || '').trim().toLowerCase();
  return code === 'CBA' || name === 'cba';
}

export function normalizeCbaExamName(value?: string | null): (typeof CBA_EXAM_NAMES)[number] | null {
  const raw = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (raw === 'midterm') return 'Mid-Term';
  if (raw === 'finalterm') return 'Final Term';
  return null;
}

export function withCbaProgramme<T extends { code: string; name: string; productGroup?: string }>(products: T[]): T[] {
  if (products.some((product) => isCbaOmrProgramme(product.code, product.name))) return products;
  return [...products, { code: 'CBA', name: 'CBA', productGroup: 'CBA' } as T];
}

export type OmrAssessment = {
  id: string;
  _id?: string;
  name: string;
  productCode: string;
  productName?: string;
  classNumber: string;
  subject: string;
  examName?: string;
  /** Exact "Program" bubble label this paper corresponds to (see OMR_PROGRAM_LABELS). */
  program?: string;
  /** Exact "Test Name" bubble label this paper corresponds to (see OMR_TEST_NAME_LABELS). */
  testName?: string;
  stream?: string;
  examDate?: string;
  durationMinutes?: number;
  totalQuestions: number;
  totalMarks: number;
  rollNumberLength?: number;
  rollNumberAlignment?: 'left' | 'right';
  questionPaperUrl?: string;
  questionPaperType?: 'pdf' | 'images' | 'none';
  questionPaperImages?: string[];
  questions: OmrQuestion[];
  targetSchoolAdminIds?: string[];
  sections?: string[];
  status: 'draft' | 'published' | 'closed';
  publishedAt?: string;
  instructions?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type OmrSheetResult = {
  rankNational?: number | null;
  state?: string | null;
  id: string;
  assessmentId: string;
  schoolAdminId?: string | null;
  rollNumber?: string;
  studentName?: string;
  classNumber?: string;
  section?: string;
  imageUrl: string;
  correctedImageUrl?: string;
  status: 'pending' | 'processed' | 'error' | 'manual';
  scanSource?: 'scanned' | 'manual';
  scannedProgram?: string;
  scannedTestName?: string;
  programMismatch?: boolean;
  testNameMismatch?: boolean;
  scanWarnings?: string[];
  scanConfidence?: number;
  marksObtained?: number;
  totalMarks?: number;
  correctCount?: number;
  wrongCount?: number;
  skippedCount?: number;
  percentage?: number;
  /** Bubble answers keyed by question number, e.g. { "1": ["A"], "5": ["A", "C"] }. */
  answers?: Record<string, string[]>;
  rankClass?: number;
  rankSection?: number;
  rankSchool?: number;
  /** False until Super Admin releases this rank to schools. */
  stateRankReleased?: boolean;
  nationalRankReleased?: boolean;
  createdAt?: string;
  schoolName?: string | null;
  schoolCode?: string | null;
  /** Rank among participants in the same state. Missing state leaves this unavailable. */
  rankState?: number | null;
  /** Marks split by question subject (or the paper subject when questions have none). */
  subjectMarks?: Record<string, { obtained: number; total: number; correct?: number; wrong?: number; skipped?: number }>;
};

/** One test sheet's worth of subject papers (e.g. Maths/Physics/Chemistry/Biology
 * OT-1) that share the same testName + program + classNumber bubbles, so their
 * per-subject results can be merged into one combined report row per student —
 * matching the physical test-tracking sheet. */
export type OmrTestReportGroup = {
  key: string;
  name: string;
  testName: string;
  program: string;
  classNumber: string;
  /** Academic stream code (MPC, MBIPC, …) — part of the report identity. */
  stream?: string;
  examDate?: string | null;
  subjects: string[];
  assessmentIds: string[];
  /** Schools see State rank only after Super Admin releases it. */
  stateRankReleased?: boolean;
  /** Schools see National rank only after Super Admin releases it. */
  nationalRankReleased?: boolean;
  /** CBA downloads list marked options. IIT downloads keep marks and ranks. */
  resultFormat?: 'marks' | 'responses';
  responseColumns?: OmrResponseColumn[];
};

export type OmrResponseColumn = {
  key: string;
  label: string;
};

export type OmrTestReportRow = {
  rankNational?: number | null;
  state?: string | null;
  schoolAdminId?: string | null;
  schoolName?: string | null;
  schoolCode?: string | null;
  rollNumber: string | null;
  studentName: string | null;
  classNumber: string | null;
  section: string | null;
  marks: Record<string, { obtained: number; total: number }>;
  total: number;
  totalPossible: number;
  percentage: number;
  rank: number;
  /** Rank within the student's own school. */
  rankSchool?: number;
  /** Rank among participants in the same state. */
  rankState?: number | null;
  stateRankReleased?: boolean;
  nationalRankReleased?: boolean;
  /** Question key → marked option, present on CBA response reports. */
  responses?: Record<string, string>;
};

/** One school present in a cross-school (super admin) test report. */
export type OmrTestReportSchool = {
  schoolAdminId: string;
  schoolCode: string | null;
  schoolName: string | null;
  studentsCount: number;
};

export type OmrTestReport = OmrTestReportGroup & {
  rows: OmrTestReportRow[];
  schools?: OmrTestReportSchool[];
};

export type OmrLeaderboardEntry = {
  rankNational?: number | null;
  state?: string | null;
  rankState?: number | null;
  stateRankReleased?: boolean;
  nationalRankReleased?: boolean;
  sheetId: string;
  studentId: string | null;
  studentName: string | null;
  rollNumber: string | null;
  classNumber: string | null;
  section: string | null;
  schoolName?: string | null;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  rank: number;
  isMe?: boolean;
};

export type OmrLeaderboardSection = {
  topper: OmrLeaderboardEntry | null;
  entries: OmrLeaderboardEntry[];
};

export type OmrSubjectLeaderboard = OmrLeaderboardSection & { subject: string };

export type OmrLeaderboard = {
  schools?: OmrSchoolRank[];
  assessment: OmrAssessment;
  schoolName?: string | null;
  overall: OmrLeaderboardSection;
  bySubject: OmrSubjectLeaderboard[];
};

export type OmrSchoolOption = {
  _id: string;
  schoolName?: string;
  fullName?: string;
  name?: string;
  email?: string;
  username?: string;
};

function authHeaders(json = true): HeadersInit {
  const token = localStorage.getItem('authToken');
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as { message?: string }).message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return ((body as { data?: T }).data ?? body) as T;
}

function idOf(row: Partial<OmrAssessment> | null | undefined): string {
  return String(row?.id || row?._id || '');
}

export type OmrAssignmentSchool = {
  id: string;
  schoolName: string;
  schoolCode?: string;
  email?: string;
  contactPerson?: string;
};

export async function saListOmrAssignmentSchools(params: {
  productCode: string;
  productName?: string;
  classNumber?: string;
  stream?: string;
  subject?: string;
}): Promise<OmrAssignmentSchool[]> {
  const q = new URLSearchParams();
  q.set('productCode', params.productCode);
  if (params.productName) q.set('productName', params.productName);
  if (params.classNumber) q.set('classNumber', params.classNumber);
  if (params.stream) q.set('stream', params.stream);
  if (params.subject) q.set('subject', params.subject);
  const res = await apiFetch(`/api/super-admin/omr/assignment-schools?${q.toString()}`);
  const rows = await parseJson<OmrAssignmentSchool[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function saListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/super-admin/omr/assessments');
  const rows = await parseJson<OmrAssessment[]>(res);
  return (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, id: idOf(r) }));
}

export async function saGetOmrAssessment(id: string): Promise<OmrAssessment> {
  const res = await apiFetch(`/api/super-admin/omr/assessments/${id}`);
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saCreateOmrAssessment(body: Record<string, unknown>): Promise<OmrAssessment> {
  const res = await apiFetch('/api/super-admin/omr/assessments', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saUpdateOmrAssessment(
  id: string,
  body: Record<string, unknown>,
): Promise<OmrAssessment> {
  const res = await apiFetch(`/api/super-admin/omr/assessments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saDeleteOmrAssessment(id: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/omr/assessments/${id}`, { method: 'DELETE' });
  await parseJson(res);
}

export async function saImportOmrAnswerKeyText(
  id: string,
  answerKeyText: string,
): Promise<OmrAssessment> {
  const res = await apiFetch(`/api/super-admin/omr/assessments/${id}/answer-key`, {
    method: 'POST',
    headers: authHeaders(true),
    body: JSON.stringify({ answerKeyText }),
  });
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saImportOmrAnswerKeyFile(id: string, file: File): Promise<OmrAssessment> {
  const form = new FormData();
  form.append('file', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/omr/assessments/${id}/answer-key`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saUploadOmrQuestionPaper(id: string, file: File): Promise<OmrAssessment> {
  const form = new FormData();
  form.append('file', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/omr/assessments/${id}/question-paper`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  const row = await parseJson<OmrAssessment>(res);
  return { ...row, id: idOf(row) };
}

export async function saListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  // Some historical scans were saved against a sibling subject record for the
  // same physical test. The server keeps exact-id results authoritative and
  // only falls back to that test group when this assessment has no own rows.
  const res = await apiFetch(
    `/api/super-admin/omr/assessments/${assessmentId}/results?includeRelated=true`,
  );
  const rows = await parseJson<OmrSheetResult[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function saDeleteOmrSheet(sheetId: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/omr/sheets/${sheetId}`, { method: 'DELETE' });
  await parseJson(res);
}

export async function saDeleteOmrSheets(sheetIds: string[]): Promise<string[]> {
  const res = await apiFetch('/api/super-admin/omr/sheets/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ sheetIds }),
  });
  const data = await parseJson<{ ids?: string[]; deleted?: number }>(res);
  return Array.isArray(data?.ids) ? data.ids : sheetIds;
}

export type OmrStorageStats = {
  sheetsBytes: number;
  sheetsFiles: number;
  sheetsGb: number;
  correctedBytes: number;
  correctedFiles: number;
  correctedGb: number;
  rawReviewBytes: number;
  rawReviewFiles: number;
  rawReviewGb: number;
  totalBytes: number;
  totalGb: number;
  submittedSheetsWithPhotos: number;
};

export async function saGetOmrStorageStats(): Promise<OmrStorageStats> {
  const res = await apiFetch('/api/super-admin/omr/storage');
  return parseJson<OmrStorageStats>(res);
}

export async function saPurgeOmrSubmittedPhotos(): Promise<{
  deletedFiles: number;
  clearedSheets: number;
  skippedProtected: number;
  totalGb: number;
  sheetsGb: number;
  correctedGb: number;
  rawReviewGb: number;
}> {
  const res = await apiFetch('/api/super-admin/omr/storage/purge-submitted-photos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'delete-submitted-photos' }),
  });
  return parseJson(res);
}

export async function saListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await apiFetch('/api/super-admin/omr/test-reports');
  const rows = await parseJson<OmrTestReportGroup[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function saGetOmrTestReport(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream' | 'assessmentIds'>,
  opts: { schoolAdminId?: string } = {},
): Promise<OmrTestReport> {
  const q = new URLSearchParams();
  if (group.key) q.set('key', group.key);
  q.set('testName', group.testName);
  q.set('program', group.program || '');
  q.set('classNumber', group.classNumber || '');
  q.set('stream', group.stream || '');
  if (group.assessmentIds?.length) q.set('assessmentIds', group.assessmentIds.join(','));
  if (opts.schoolAdminId) q.set('schoolAdminId', opts.schoolAdminId);
  const res = await apiFetch(`/api/super-admin/omr/test-report?${q.toString()}`);
  const data = await parseJson<OmrTestReport>(res);
  return {
    ...data,
    rows: Array.isArray(data?.rows) ? data.rows : [],
    schools: Array.isArray(data?.schools) ? data.schools : [],
  };
}

export async function saSetOmrRankRelease(input: {
  key: string;
  scope: 'state' | 'national';
  released: boolean;
}): Promise<{ key: string; stateRankReleased: boolean; nationalRankReleased: boolean }> {
  const res = await apiFetch('/api/super-admin/omr/test-reports/rank-release', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

/** Releases State and National ranks for every OMR test report. */
export async function saReleaseAllOmrResults(): Promise<{ count: number }> {
  const res = await apiFetch('/api/super-admin/omr/test-reports/release-all', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return parseJson(res);
}

export async function adminListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/admin/omr/assessments');
  const rows = await parseJson<OmrAssessment[]>(res);
  return (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, id: idOf(r) }));
}

export async function adminListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  const res = await apiFetch(`/api/admin/omr/assessments/${assessmentId}/results`);
  const rows = await parseJson<OmrSheetResult[]>(res);
  return Array.isArray(rows) ? rows : [];
}

function testReportQuery(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
): string {
  const q = new URLSearchParams();
  if (group.key) q.set('key', group.key);
  q.set('testName', group.testName);
  q.set('program', group.program || '');
  q.set('classNumber', group.classNumber || '');
  q.set('stream', group.stream || '');
  return `?${q.toString()}`;
}

export async function adminListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await apiFetch('/api/admin/omr/test-reports');
  const rows = await parseJson<OmrTestReportGroup[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function adminGetOmrTestReport(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
): Promise<OmrTestReport> {
  const res = await apiFetch(`/api/admin/omr/test-report${testReportQuery(group)}`);
  const data = await parseJson<OmrTestReport>(res);
  return { ...data, rows: Array.isArray(data?.rows) ? data.rows : [] };
}

export async function studentListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/student/omr/assessments');
  const rows = await parseJson<OmrAssessment[]>(res);
  return (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, id: idOf(r) }));
}

export async function studentListOmrResults(): Promise<OmrSheetResult[]> {
  const res = await apiFetch('/api/student/omr/results');
  const rows = await parseJson<OmrSheetResult[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function teacherListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/teacher/omr/assessments');
  const rows = await parseJson<OmrAssessment[]>(res);
  return (Array.isArray(rows) ? rows : []).map((r) => ({ ...r, id: idOf(r) }));
}

export async function teacherListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  const res = await apiFetch(`/api/teacher/omr/assessments/${assessmentId}/results`);
  const rows = await parseJson<OmrSheetResult[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function teacherListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await apiFetch('/api/teacher/omr/test-reports');
  const rows = await parseJson<OmrTestReportGroup[]>(res);
  return Array.isArray(rows) ? rows : [];
}

export async function teacherGetOmrTestReport(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
): Promise<OmrTestReport> {
  const res = await apiFetch(`/api/teacher/omr/test-report${testReportQuery(group)}`);
  const data = await parseJson<OmrTestReport>(res);
  return { ...data, rows: Array.isArray(data?.rows) ? data.rows : [] };
}

function leaderboardQuery(params?: { classNumber?: string; section?: string }): string {
  const q = new URLSearchParams();
  if (params?.classNumber) q.set('classNumber', params.classNumber);
  if (params?.section) q.set('section', params.section);
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

function normalizeOmrLeaderboard(data: OmrLeaderboard): OmrLeaderboard {
  if (!data?.overall) throw new Error('Failed to load leaderboard');
  return {
    ...data,
    overall: {
      topper: data.overall.topper ?? null,
      entries: Array.isArray(data.overall.entries) ? data.overall.entries : [],
    },
    bySubject: Array.isArray(data.bySubject) ? data.bySubject : [],
  };
}

export async function adminGetOmrLeaderboard(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrLeaderboard> {
  const res = await apiFetch(
    `/api/admin/omr/assessments/${assessmentId}/leaderboard${leaderboardQuery(params)}`,
  );
  return normalizeOmrLeaderboard(await parseJson<OmrLeaderboard>(res));
}

export async function teacherGetOmrLeaderboard(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrLeaderboard> {
  const res = await apiFetch(
    `/api/teacher/omr/assessments/${assessmentId}/leaderboard${leaderboardQuery(params)}`,
  );
  return normalizeOmrLeaderboard(await parseJson<OmrLeaderboard>(res));
}

export async function studentGetOmrLeaderboard(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrLeaderboard> {
  const res = await apiFetch(
    `/api/student/omr/assessments/${assessmentId}/leaderboard${leaderboardQuery(params)}`,
  );
  return normalizeOmrLeaderboard(await parseJson<OmrLeaderboard>(res));
}

/** Lightweight school list for OMR picker (skips analytics aggregations). */
export async function fetchOmrSchoolPicker(): Promise<OmrSchoolOption[]> {
  const res = await apiFetch('/api/super-admin/admins?lite=1');
  const data = await parseJson<OmrSchoolOption[] | { admins?: OmrSchoolOption[] }>(res);
  const rows = Array.isArray(data) ? data : data.admins || [];
  return rows
    .map((raw) => {
      const _id = String(raw._id || (raw as { id?: string }).id || '').trim();
      return {
        ...raw,
        _id,
        schoolName: raw.schoolName || raw.name || raw.fullName,
      };
    })
    .filter((s) => s._id);
}

export const OMR_ANSWER_KEY_CSV_TEMPLATE = `Subject,Question,Answer,Marks,Negative
Math,1,A,4,1
Math,2,B,4,1
Physics,3,C,4,1
Physics,4,D,4,1
Chemistry,5,A|B,4,1
`;

export function downloadOmrAnswerKeyTemplate() {
  const blob = new Blob([OMR_ANSWER_KEY_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'omr-answer-key-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function parseAnswerKeyCsvClient(text: string): OmrQuestion[] {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const rows: OmrQuestion[] = [];
  let colMap: {
    subject: number;
    number: number;
    answer: number;
    marks: number;
    negative: number;
  } | null = null;

  const normalizeChoice = (value: string) =>
    String(value || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const normalizeAnswerList = (raw: string) =>
    [...new Set(String(raw || '').split(/[,|/]/).map(normalizeChoice).filter(Boolean))].sort();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (!parts.length) continue;

    if (i === 0 && /question/i.test(line) && /answer/i.test(line)) {
      const lower = parts.map((p) => p.toLowerCase());
      colMap = {
        subject: lower.findIndex((p) => /subject/.test(p)),
        number: lower.findIndex((p) => /question|q\.?\s*no|qnum|number/.test(p)),
        answer: lower.findIndex((p) => /answer|key|correct/.test(p)),
        marks: lower.findIndex((p) => /^marks?$|positive|pos/.test(p) && !/neg/.test(p)),
        negative: lower.findIndex((p) => /neg/.test(p)),
      };
      if (colMap.number < 0) colMap.number = 0;
      if (colMap.answer < 0) colMap.answer = 1;
      continue;
    }

    let number: number;
    let answerRaw: string | undefined;
    let marksRaw: string | undefined;
    let negRaw: string | undefined;
    let subject: string | undefined;

    if (colMap) {
      number = parseInt(parts[colMap.number], 10);
      answerRaw = parts[colMap.answer];
      marksRaw = colMap.marks >= 0 ? parts[colMap.marks] : undefined;
      negRaw = colMap.negative >= 0 ? parts[colMap.negative] : undefined;
      subject = colMap.subject >= 0 ? parts[colMap.subject] : undefined;
    } else if (
      /^[A-Za-z]/.test(parts[0]) &&
      parts.length >= 3 &&
      Number.isFinite(parseInt(parts[1], 10))
    ) {
      subject = parts[0];
      number = parseInt(parts[1], 10);
      answerRaw = parts[2];
      marksRaw = parts[3];
      negRaw = parts[4];
    } else {
      number = parseInt(parts[0], 10);
      answerRaw = parts[1];
      marksRaw = parts[2];
      negRaw = parts[3];
    }

    if (!Number.isFinite(number) || number < 1) continue;
    const correctAnswers = normalizeAnswerList(answerRaw || '');
    if (!correctAnswers.length) continue;
    const marks = marksRaw != null && marksRaw !== '' ? Number(marksRaw) : 1;
    const negativeMarks = negRaw != null && negRaw !== '' ? Number(negRaw) : 0;
    rows.push({
      number,
      subject: subject ? String(subject).trim() : undefined,
      correctAnswers,
      marks: Number.isFinite(marks) ? marks : 1,
      negativeMarks: Number.isFinite(negativeMarks) ? Math.max(0, negativeMarks) : 0,
    });
  }
  return rows.sort((a, b) => a.number - b.number);
}

export function questionsToCsv(questions: OmrQuestion[]): string {
  const header = 'Subject,Question,Answer,Marks,Negative';
  const body = questions
    .map(
      (q) =>
        `${q.subject || ''},${q.number},${(q.correctAnswers || []).join('|')},${q.marks},${q.negativeMarks || 0}`,
    )
    .join('\n');
  return `${header}\n${body}`;
}

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Excel treats bare 8/80 as a date (Aug-80). Force text while keeping score/total display. */
function excelSafeScoreFraction(obtained: number, total: number): string {
  return `="${obtained}/${total}"`;
}

export function subjectsFromOmrResults(results: OmrSheetResult[], fallback: string[] = []): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const add = (label?: string) => {
    const subject = String(label || '').trim();
    if (!subject || seen.has(subject)) return;
    seen.add(subject);
    ordered.push(subject);
  };
  for (const row of results) {
    for (const subject of Object.keys(row.subjectMarks || {})) add(subject);
  }
  for (const subject of fallback) add(subject);
  return ordered;
}

function markedOptionsCell(value: unknown): string {
  const list = Array.isArray(value) ? value : value == null || value === '' ? [] : [value];
  return [...new Set(list.map((item) => String(item || '').trim().toUpperCase()).filter((item) => /^[A-D]$/.test(item)))]
    .sort()
    .join(', ');
}

function responseQuestionNumbers(results: OmrSheetResult[], questionCount?: number): number[] {
  let max = Number(questionCount) || 0;
  for (const row of results) {
    for (const key of Object.keys(row.answers || {})) {
      const number = Number(key);
      if (Number.isFinite(number) && number > max) max = number;
    }
  }
  if (max < 1) return [];
  return Array.from({ length: max }, (_, index) => index + 1);
}

export function omrResultsToCsv(
  results: OmrSheetResult[],
  opts: {
    assessmentName?: string;
    subjects?: string[];
    resultFormat?: 'marks' | 'responses';
    questionCount?: number;
  } = {},
): string {
  if (opts.resultFormat === 'responses') {
    const questions = responseQuestionNumbers(results, opts.questionCount);
    const header = [
      'S.NO',
      'School Code',
      'School Name',
      'Roll Number',
      'Student',
      'Class',
      'Section',
      ...questions.map((number) => `Q${number}`),
    ];
    const rows = results.map((row, idx) => [
      idx + 1,
      row.schoolCode || '',
      row.schoolName || '',
      row.rollNumber || '',
      row.studentName || '',
      row.classNumber || '',
      row.section || '',
      ...questions.map((number) => markedOptionsCell(row.answers?.[String(number)])),
    ]);
    return [header, ...rows].map((line) => line.map(csvEscape).join(',')).join('\n') + '\n';
  }
  const subjects = opts.subjects?.length ? opts.subjects : subjectsFromOmrResults(results);
  const header = [
    'S.NO',
    'School Code',
    'School Name',
    'Roll Number',
    'Student',
    'Class',
    'Section',
    ...subjects,
    'Total Marks',
    '%',
    'Rank Section',
    'Rank Class',
    'School Rank',
    'State',
      'State Rank',
      'National Rank',
    'Status',
  ];
  const rows = results.map((row, idx) => [
    idx + 1,
    row.schoolCode || '',
    row.schoolName || '',
    row.rollNumber || '',
    row.studentName || '',
    row.classNumber || '',
    row.section || '',
    ...subjects.map((subject) => {
      const marks = row.subjectMarks?.[subject];
      return marks ? excelSafeScoreFraction(marks.obtained, marks.total) : '';
    }),
    row.totalMarks != null
      ? excelSafeScoreFraction(row.marksObtained ?? 0, row.totalMarks)
      : row.marksObtained ?? '',
    row.percentage ?? '',
    row.rankSection ?? '',
    row.rankClass ?? '',
    row.rankSchool ?? '',
    // Super-admin results are returned in national score order. Older backend
    // responses did not include rankState, so keep the CSV useful by deriving
    // the same sequential rank from that order.
    row.state || '',
        row.stateRankReleased === false && row.rankState == null ? 'Not released' : (row.rankState ?? ''),
        row.nationalRankReleased === false && row.rankNational == null ? 'Not released' : (row.rankNational ?? ''),
    row.status || '',
  ]);
  return [header, ...rows].map((line) => line.map(csvEscape).join(',')).join('\n') + '\n';
}

export function omrLeaderboardToCsv(leaderboard: OmrLeaderboard): string {
  const schoolFallback = leaderboard.schoolName || '';
  const assessmentName = leaderboard.assessment?.name || 'Leaderboard';
  const sections: { board: string; entries: OmrLeaderboardEntry[] }[] = [
    { board: 'Overall', entries: leaderboard.overall?.entries || [] },
    ...(leaderboard.bySubject || []).map((s) => ({
      board: s.subject || 'Subject',
      entries: s.entries || [],
    })),
  ];
  const header = [
    'S.NO',
    'Board',
    'Rank',
    'Student',
    'Roll Number',
    'School',
    'Class',
    'Section',
    'Marks',
    'Percentage',
    'State',
    'State Rank',
    'National Rank',
  ];
  const body: (string | number)[][] = [];
  let n = 1;
  for (const section of sections) {
    for (const entry of section.entries) {
      body.push([
        n++,
        section.board,
        entry.rank ?? '',
        entry.studentName || '',
        entry.rollNumber || '',
        entry.schoolName || schoolFallback,
        entry.classNumber || '',
        entry.section || '',
        excelSafeScoreFraction(entry.marksObtained ?? 0, entry.totalMarks ?? 0),
        entry.percentage ?? '',
          entry.state || '',
          entry.stateRankReleased === false && entry.rankState == null ? 'Not released' : (entry.rankState ?? ''),
          entry.nationalRankReleased === false && entry.rankNational == null ? 'Not released' : (entry.rankNational ?? ''),
      ]);
    }
  }
  const meta: (string | number)[][] = [['Assessment', assessmentName]];
  if (schoolFallback) meta.push(['School', schoolFallback]);
  return [...meta, [], header, ...body].map((line) => line.map(csvEscape).join(',')).join('\n') + '\n';
}

export function omrLeaderboardCsvFilename(leaderboard: OmrLeaderboard): string {
  const base = leaderboard.assessment?.name || 'leaderboard';
  return `${base.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-leaderboard.csv`;
}

export type OmrRosterStudent = { rollNumber: string; studentName: string; classNumber: string; section: string; programme: string };
export async function teacherGetOmrRoster(): Promise<OmrRosterData> {
  return parseJson<OmrRosterData>(await apiFetch('/api/teacher/omr/roster', { cache: 'no-store' }));
}
export async function teacherImportOmrRoster(file: File, preview: boolean, state: string, version?: number, revision?: string): Promise<OmrRosterData> {
  const body = new FormData();
  body.append('file', file); body.append('preview', String(preview)); body.append('state', state);
  if (version !== undefined) body.append('version', String(version));
  if (revision !== undefined) body.append('revision', revision);
  return parseJson<OmrRosterData>(await fetch(`${API_BASE_URL}/api/teacher/omr/roster`, {
    method: 'POST', body, headers: authHeaders(false),
  }));
}
export type OmrRosterData = { schoolName: string; linkedSchoolName?: string; state: string; students: OmrRosterStudent[];
  count?: number; totalStudents?: number; updatedResults?: number; version?: number; revision?: string };

export type OmrRosterSummary = { schoolAdminId: string; schoolName: string; linkedSchoolName: string; schoolCode: string;
  state: string; sourceFileName: string; uploadedByName: string; updatedByName: string;
  uploadedAt?: string; updatedAt?: string; version: number; revision: string; count: number };
export type ManagedOmrRoster = OmrRosterSummary & { students: OmrRosterStudent[] };
const rosterAdminUrl = (schoolId: string) => `/api/super-admin/omr/rosters/${encodeURIComponent(schoolId)}`;
export async function saListOmrRosters(): Promise<OmrRosterSummary[]> {
  return parseJson(await apiFetch('/api/super-admin/omr/rosters', { cache: 'no-store' }));
}
export async function saGetOmrRoster(schoolId: string): Promise<ManagedOmrRoster> {
  return parseJson(await apiFetch(rosterAdminUrl(schoolId), { cache: 'no-store' }));
}
export async function saUpdateOmrRoster(roster: ManagedOmrRoster): Promise<ManagedOmrRoster> {
  return parseJson(await apiFetch(rosterAdminUrl(roster.schoolAdminId), { method: 'PUT', body: JSON.stringify({
    version: roster.version, revision: roster.revision, schoolName: roster.schoolName, state: roster.state, students: roster.students,
  }) }));
}
export async function saDeleteOmrRoster(schoolId: string, version: number, revision: string): Promise<void> {
  await parseJson(await apiFetch(rosterAdminUrl(schoolId), { method: 'DELETE', body: JSON.stringify({ version, revision }) }));
}
export async function saImportOmrRoster(schoolId: string, file: File, preview: boolean, state: string, version: number, revision: string): Promise<ManagedOmrRoster> {
  const body = new FormData();
  body.append('file', file); body.append('preview', String(preview)); body.append('state', state); body.append('version', String(version));
  body.append('revision', revision);
  return parseJson(await fetch(`${API_BASE_URL}${rosterAdminUrl(schoolId)}/import`, { method: 'POST', headers: authHeaders(false), body }));
}
export type OmrSchoolRank = { schoolAdminId: string; schoolName: string; state?: string | null;
  rankNational: number | null; rankState: number | null; stateRankReleased?: boolean;
  nationalRankReleased?: boolean; averagePercentage: number; sheetsCount: number };
export function omrStudentLabel(student: { studentName?: string | null; rollNumber?: string | null }): string {
  return [student.rollNumber ? `Roll ${student.rollNumber}` : null, student.studentName || 'Name not matched'].filter(Boolean).join(' — ');
}
