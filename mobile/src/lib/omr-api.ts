import { File as FsFile, UploadType } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { saFetch } from '@/src/lib/super-admin/fetch';
import { apiFetch, API_BASE_URL, fetchWithTimeout, getToken, unwrapApiData, unwrapApiRows } from '@/src/lib/api';

const SA = '/api/super-admin';

/** Expo's fetch cannot encode RN `{ uri, name, type }` FormData parts (throws
 * "Unsupported FormDataPart implementation"). Native uploads stream the file. */
type MultipartJson = {
  data?: unknown;
  message?: string;
  alreadyScannedRolls?: string[];
  [key: string]: unknown;
};

function compactParams(
  params?: Record<string, string | undefined>,
): Record<string, string> | undefined {
  if (!params) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

function uriNeedsCacheCopy(uri: string): boolean {
  const u = uri.trim();
  return (
    u.startsWith('content://') ||
    u.startsWith('ph://') ||
    u.startsWith('assets-library://') ||
    (Platform.OS === 'android' && !u.startsWith('file'))
  );
}

async function localFileForUpload(uri: string, fileName: string): Promise<FsFile> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.bin';
  const copyToCache = async () => {
    const dest = `${LegacyFS.cacheDirectory}omr-upload-${Date.now()}-${safeName}`;
    await LegacyFS.copyAsync({ from: uri, to: dest });
    return new FsFile(dest);
  };
  if (uriNeedsCacheCopy(uri)) return copyToCache();
  try {
    const info = await LegacyFS.getInfoAsync(uri);
    if (info.exists) return new FsFile(uri);
  } catch {
    /* gallery/camera URIs that File cannot open still copy into cache */
  }
  return copyToCache();
}

async function postMultipartFile(opts: {
  url: string;
  fileUri: string;
  fieldName: string;
  fileName: string;
  mimeType: string;
  headers?: Record<string, string>;
  parameters?: Record<string, string | undefined>;
  signal?: AbortSignal;
}): Promise<{ status: number; json: MultipartJson }> {
  const parameters = compactParams(opts.parameters);
  if (Platform.OS === 'web') {
    const form = new FormData();
    if (parameters) {
      Object.entries(parameters).forEach(([key, value]) => form.append(key, value));
    }
    form.append(opts.fieldName, {
      uri: opts.fileUri,
      name: opts.fileName,
      type: opts.mimeType,
    } as unknown as Blob);
    const res = await fetch(opts.url, {
      method: 'POST',
      headers: opts.headers,
      body: form,
      signal: opts.signal,
    });
    const json = (await res.json().catch(() => ({}))) as MultipartJson;
    return { status: res.status, json };
  }

  const file = await localFileForUpload(opts.fileUri, opts.fileName);
  const result = await file.upload(opts.url, {
    httpMethod: 'POST',
    uploadType: UploadType.MULTIPART,
    fieldName: opts.fieldName,
    mimeType: opts.mimeType,
    headers: opts.headers,
    parameters,
    signal: opts.signal,
    sessionType: 'foreground',
  });
  let json: MultipartJson = {};
  try {
    json = JSON.parse(result.body || '{}') as MultipartJson;
  } catch {
    json = { message: String(result.body || '').slice(0, 300) };
  }
  return { status: result.status, json };
}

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
  rollNumber?: string;
  studentName?: string;
  studentFound?: boolean;
  classNumber?: string;
  section?: string;
  /** School display name — set only on cross-school (super admin) result views. */
  schoolName?: string | null;
  /** School code — set only on cross-school (super admin) result views. */
  schoolCode?: string | null;
  imageUrl: string;
  correctedImageUrl?: string;
  answers?: Record<string, string[]>;
  status: 'pending' | 'processed' | 'error' | 'manual';
  scanSource?: 'scanned' | 'manual';
  scannedProgram?: string;
  scannedProgramConfidence?: number;
  scannedTestName?: string;
  scannedTestNameConfidence?: number;
  rollNumberConfidence?: number;
  scanConfidence?: number;
  programMismatch?: boolean;
  testNameMismatch?: boolean;
  scanWarnings?: string[];
  marksObtained?: number;
  totalMarks?: number;
  correctCount?: number;
  wrongCount?: number;
  skippedCount?: number;
  percentage?: number;
  rankClass?: number;
  rankSection?: number;
  rankSchool?: number;
  /** Rank among participants in the same state. Missing state leaves this unavailable. */
  rankState?: number | null;
  stateRankReleased?: boolean;
  nationalRankReleased?: boolean;
  batchId?: string;
  createdAt?: string;
  /** Marks split by question subject (or the paper subject when questions have none). */
  subjectMarks?: Record<string, { obtained: number; total: number; correct?: number; wrong?: number; skipped?: number }>;
  assessment?: {
    name?: string;
    testName?: string;
    program?: string;
    stream?: string;
    productCode?: string;
    classNumber?: string;
    subject?: string;
    examDate?: string;
    totalMarks?: number;
    questions?: OmrQuestion[];
  } | null;
};

/** One roll-number column as read by the scanner. */
export type RollNumberDigit = {
  /** 1-indexed column, left to right. */
  position: number;
  /** The digit read at this column, or null when no bubble cleared threshold. */
  digit: string | null;
  confidence: number;
  status: 'confident' | 'low-confidence' | 'ambiguous' | 'unmarked';
};

/** Result of scanning a single captured sheet, before it's submitted. */
export type OmrScanResult = {
  ok: boolean;
  error?: string;
  message?: string;
  /** Set on a rejected capture (quality gate / no document found) — the
   * same status vocabulary as the live-detection loop. */
  status?: string;
  /** Present (non-empty) when the full-scan pipeline couldn't lock onto all
   * four paper corners — e.g. ['tl', 'br']. */
  missingCorners?: string[];
  aligned?: boolean;
  qualityScore?: number;
  qualityScores?: Record<string, number | boolean | null>;
  rollNumber?: string;
  rollNumberComplete?: boolean;
  rollNumberConfidence?: number;
  rollNumberAmbiguousPositions?: number[];
  /** Per-column detail (1-indexed) for the roll-number digit strip. */
  rollNumberDigits?: RollNumberDigit[];
  program?: string | null;
  programConfidence?: number;
  testName?: string | null;
  testNameConfidence?: number;
  answers?: OmrSheetAnswers;
  /** Per-question decode detail (status, confidence, per-bubble scores). */
  answerDetails?: Record<
    string,
    {
      status: 'answered' | 'blank' | 'multi' | 'uncertain' | string;
      confidence: number;
      threshold?: number;
      marked: string[];
      /** Option(s) the scanner thinks the child meant when it sent the question for review. */
      candidate?: string | null;
      bubbles: Record<
        string,
        { fillRatio: number; darkness: number; confidence: number; localContrast?: number }
      >;
    }
  >;
  answeredCount?: number;
  multiMarkedQuestions?: number[];
  skippedQuestions?: number[];
  /** Questions the decoder flagged as too low-confidence to trust. */
  uncertain?: number[];
  /** Roll grid + handwritten digit boxes, as 0..1 fractions of the corrected sheet image. */
  rollRegion?: { x: number; y: number; w: number; h: number } | null;
  /** Overall sheet decode confidence (0..1). Scans below the server minimum are rejected. */
  scanConfidence?: number;
  /** True once every question the scanner flagged as multi/uncertain has been resolved by a teacher. */
  manuallyVerified?: boolean;
  questionConfidenceMean?: number;
  warnings?: string[];
  assessmentProgram?: string | null;
  assessmentTestName?: string | null;
  detectedProgram?: string | null;
  detectedTestName?: string | null;
  programMismatch?: boolean;
  testNameMismatch?: boolean;
  /** Roll read complete but confidence low — teacher should verify digits. */
  rollNeedsReview?: boolean;
  /** Perspective-corrected sheet image saved server-side during the scan. */
  correctedImageUrl?: string;
  /** null = roll number wasn't clear enough to look up; false = looked up, no match. */
  studentFound?: boolean | null;
  studentName?: string | null;
  studentNameSource?: 'roster' | 'account' | 'manual';
  /** True when this roll already has a submitted sheet for the assessment at this school. */
  alreadyScanned?: boolean;
};

/** Shared validation status vocabulary — must match
 * backend/omr/constants.py's STATUS_* / VALIDATION_MESSAGES exactly, since
 * mobile's QualityValidator maps these 1:1 to display text. */
export type OmrValidationStatus =
  | 'no-document'
  | 'too-far'
  | 'partial-corners'
  | 'blurry'
  | 'unstable'
  | 'dark'
  | 'glare'
  | 'low-quality'
  | 'ready'
  | 'error';

export type OmrLiveOverlay = {
  imageWidth: number;
  imageHeight: number;
  /** Normalized 0..1 quad corners [tl,tr,br,bl]. */
  documentQuad: number[][];
};

/** One tick of the live document-detection loop (POST /omr/detect-live) —
 * cheap, no file writes, drives the live polygon overlay + auto-capture. */
export type OmrLiveDetectionResult = {
  ok: boolean;
  /** Coarse aligned bubble appearance; used only to detect a new physical page. */
  markSignature?: string;
  sheetRecognized?: boolean;
  status?: OmrValidationStatus;
  message?: string;
  cornersFound?: number; // 0..4
  allCornersFound?: boolean;
  confidence?: number; // 0..1
  fillFraction?: number; // 0..1
  overlay?: OmrLiveOverlay | null;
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
  /** Set only in the student-facing leaderboard, to highlight their own row. */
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

export type OmrSchoolAssessmentSummary = {
  assessmentId: string;
  name: string;
  subject?: string;
  classNumber?: string;
  examDate?: string;
  sheetsCount: number;
  averagePercentage: number;
  topper: OmrLeaderboardEntry | null;
};

export type OmrSchoolSummary = {
  totalAssessments: number;
  totalSheets: number;
  overallAveragePercentage: number;
  assessments: OmrSchoolAssessmentSummary[];
};

/** One test sheet's worth of subject papers (e.g. Maths/Physics/Chemistry/Biology
 * OT-1) that share the same testName + program + classNumber bubbles, so their
 * per-subject results can be merged into one combined report row per student —
 * matching the physical test-tracking sheet. */
export type OmrTestReportGroup = {
  key: string;
  /** Same "Title" the assignment was created with in Super Admin — shown the
   * same way the per-subject picker already shows OmrAssessment.name. */
  name: string;
  testName: string;
  program: string;
  classNumber: string;
  /** Academic stream code (MPC, MBIPC, …) — part of the report identity. */
  stream?: string;
  examDate?: string | null;
  subjects: string[];
  assessmentIds: string[];
  stateRankReleased?: boolean;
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

/** Cross-school ranking for one assessment — how every school that scanned
 * sheets for this paper compares against the others. Super admin only. */
export type OmrSchoolLeaderboardEntry = {
  rankState?: number | null;
  rankNational?: number | null;
  state?: string | null;
  schoolAdminId: string;
  schoolName: string;
  sheetsCount: number;
  averagePercentage: number;
  topper: OmrLeaderboardEntry | null;
  rank: number;
};

export type OmrSchoolLeaderboard = {
  assessment: OmrAssessment;
  schools: OmrSchoolLeaderboardEntry[];
};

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
  const res = await saFetch<OmrAssignmentSchool[]>(`${SA}/omr/assignment-schools?${q.toString()}`);
  if (!res.ok) throw new Error(res.message || 'Failed to list schools for this paper');
  return Array.isArray(res.data) ? res.data : [];
}

export async function saListOmrAssessments(params?: {
  productCode?: string;
  classNumber?: string;
  status?: string;
}): Promise<OmrAssessment[]> {
  const q = new URLSearchParams();
  if (params?.productCode) q.set('productCode', params.productCode);
  if (params?.classNumber) q.set('classNumber', params.classNumber);
  if (params?.status) q.set('status', params.status);
  const qs = q.toString();
  const path = `${SA}/omr/assessments${qs ? `?${qs}` : ''}`;
  const res = await saFetch<OmrAssessment[]>(path);
  if (!res.ok) {
    const detail = res.message?.trim() || `HTTP ${res.status || 'network error'}`;
    const where = `${API_BASE_URL}${path}`;
    throw new Error(
      res.status
        ? `Failed to list assessments (${res.status}): ${detail}\n${where}`
        : `Failed to list assessments: ${detail}\n${where}`,
    );
  }
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((r) => ({ ...r, id: idOf(r) }));
}

export async function saGetOmrAssessment(id: string): Promise<OmrAssessment> {
  const res = await saFetch<OmrAssessment>(`${SA}/omr/assessments/${id}`);
  if (!res.ok) throw new Error(res.message || 'Failed to load assessment');
  return { ...res.data, id: idOf(res.data) };
}

export async function saCreateOmrAssessment(body: Record<string, unknown>): Promise<OmrAssessment> {
  const res = await saFetch<OmrAssessment>(`${SA}/omr/assessments`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to create assessment');
  return { ...res.data, id: idOf(res.data) };
}

export async function saUpdateOmrAssessment(
  id: string,
  body: Record<string, unknown>,
): Promise<OmrAssessment> {
  const res = await saFetch<OmrAssessment>(`${SA}/omr/assessments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to update assessment');
  return { ...res.data, id: idOf(res.data) };
}

export async function saDeleteOmrAssessment(id: string): Promise<void> {
  const res = await saFetch(`${SA}/omr/assessments/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(res.message || 'Failed to delete assessment');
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
  const res = await saFetch<OmrStorageStats>(`${SA}/omr/storage`);
  if (!res.ok) throw new Error(res.message || 'Failed to load OMR storage');
  return res.data;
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
  const res = await saFetch<{
    deletedFiles: number;
    clearedSheets: number;
    skippedProtected: number;
    totalGb: number;
    sheetsGb: number;
    correctedGb: number;
    rawReviewGb: number;
  }>(`${SA}/omr/storage/purge-submitted-photos`, {
    method: 'POST',
    body: JSON.stringify({ confirm: 'delete-submitted-photos' }),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to delete submitted OMR photos');
  return res.data;
}

export async function saImportOmrAnswerKey(
  id: string,
  opts: { fileUri?: string; fileName?: string; answerKeyText?: string },
): Promise<OmrAssessment> {
  if (opts.answerKeyText) {
    const res = await saFetch<OmrAssessment>(`${SA}/omr/assessments/${id}/answer-key`, {
      method: 'POST',
      body: JSON.stringify({ answerKeyText: opts.answerKeyText }),
    });
    if (!res.ok) throw new Error(res.message || 'Failed to import answer key');
    return { ...res.data, id: idOf(res.data) };
  }
  const token = await getToken();
  const { status, json } = await postMultipartFile({
    url: `${API_BASE_URL}${SA}/omr/assessments/${id}/answer-key`,
    fileUri: opts.fileUri || '',
    fieldName: 'file',
    fileName: opts.fileName || 'answer-key.csv',
    mimeType: 'text/csv',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const data = json.data as OmrAssessment | undefined;
  if (status < 200 || status >= 300 || !data) {
    throw new Error(json.message || 'Failed to import answer key');
  }
  return { ...data, id: idOf(data) };
}

export async function saUploadOmrQuestionPaper(
  id: string,
  fileUri: string,
  fileName: string,
  mimeType?: string,
): Promise<OmrAssessment> {
  const token = await getToken();
  const { status, json } = await postMultipartFile({
    url: `${API_BASE_URL}${SA}/omr/assessments/${id}/question-paper`,
    fileUri,
    fieldName: 'file',
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const data = json.data as OmrAssessment | undefined;
  if (status < 200 || status >= 300 || !data) throw new Error(json.message || 'Failed to upload paper');
  return { ...data, id: idOf(data) };
}

export async function saListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  // Match desktop SA: fall back to sibling papers in the same test when this
  // assessment id has no sheets of its own (historical wrong-paper linkage).
  const res = await saFetch<OmrSheetResult[]>(
    `${SA}/omr/assessments/${assessmentId}/results?includeRelated=true`,
  );
  if (!res.ok) throw new Error(res.message || 'Failed to list results');
  return res.data || [];
}

export async function saListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await saFetch<OmrTestReportGroup[]>(`${SA}/omr/test-reports`);
  if (!res.ok) throw new Error(res.message || 'Failed to load test reports');
  return res.data || [];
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
  const res = await saFetch<OmrTestReport>(`${SA}/omr/test-report?${q.toString()}`);
  if (!res.ok || !res.data) throw new Error(res.message || 'Failed to load test report');
  return {
    ...res.data,
    rows: Array.isArray(res.data.rows) ? res.data.rows : [],
    schools: Array.isArray(res.data.schools) ? res.data.schools : [],
  };
}

export async function saSetOmrRankRelease(input: {
  key: string;
  scope: 'state' | 'national';
  released: boolean;
}): Promise<{ key: string; stateRankReleased: boolean; nationalRankReleased: boolean }> {
  const res = await saFetch<{ key: string; stateRankReleased: boolean; nationalRankReleased: boolean }>(
    `${SA}/omr/test-reports/rank-release`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  if (!res.ok || !res.data) throw new Error(res.message || 'Failed to update rank release');
  return res.data;
}

/** Releases State and National ranks for every OMR test report. */
export async function saReleaseAllOmrResults(): Promise<{ count: number }> {
  const res = await saFetch<{ count: number }>(`${SA}/omr/test-reports/release-all`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok || !res.data) throw new Error(res.message || 'Failed to release all results');
  return res.data;
}

export async function saGetOmrSchoolLeaderboard(assessmentId: string): Promise<OmrSchoolLeaderboard> {
  const res = await saFetch<OmrSchoolLeaderboard>(`${SA}/omr/assessments/${assessmentId}/school-leaderboard`);
  if (!res.ok) throw new Error(res.message || 'Failed to load school leaderboard');
  return res.data as OmrSchoolLeaderboard;
}

export async function teacherListOmrAssessments(params?: {
  productCode?: string;
  classNumber?: string;
  section?: string;
}): Promise<OmrAssessment[]> {
  const q = new URLSearchParams();
  if (params?.productCode) q.set('productCode', params.productCode);
  if (params?.classNumber) q.set('classNumber', params.classNumber);
  if (params?.section) q.set('section', params.section);
  const qs = q.toString();
  const res = await apiFetch(`/api/teacher/omr/assessments${qs ? `?${qs}` : ''}`);
  if (!res.ok) throw new Error(res.message || 'Failed to load assessments');
  return unwrapApiRows<OmrAssessment>(res.data).map((r) => ({ ...r, id: idOf(r) }));
}

export type OmrSheetAnswers = Record<string, string[]>;

/** Per-sheet scan provenance sent alongside a submit, so results can show
 * how the roll/program/testName/answers were captured and how confident
 * the scanner was. */
export type OmrScanMeta = {
  source: 'scanned' | 'manual';
  /** Raw header labels returned by CV, kept separately from the selected paper. */
  detectedProgram?: string | null;
  detectedTestName?: string | null;
  rollNumberConfidence?: number;
  programConfidence?: number;
  testNameConfidence?: number;
  scanConfidence?: number;
  warnings?: string[];
};

function isLocalDevRequired(): string | null {
  if (
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    process.env.EXPO_PUBLIC_FORCE_REMOTE_API !== '1' &&
    /68\.183\.90\.4|206\.189\.179\.75/.test(API_BASE_URL)
  ) {
    return `OMR needs your local PC API, not production. Restart Metro: npx expo start -c  (now: ${API_BASE_URL})`;
  }
  return null;
}

/**
 * The full OMR pipeline on a single sheet photo — perspective-correct,
 * template-align, enhance, read roll number + bubbles, validate. Used
 * identically for a camera capture and a gallery upload; pass `manualQuad`
 * only when the teacher hand-placed corners after auto-detection failed.
 * Never throws — check `ok` on the result.
 */
export async function teacherProcessOmrSheet(opts: {
  uri: string;
  assessmentId?: string;
  section?: string;
  manualQuad?: number[][];
}): Promise<OmrScanResult> {
  const devError = isLocalDevRequired();
  if (devError) return { ok: false, error: devError };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const token = await getToken();
    // eslint-disable-next-line no-console
    console.log(`[omr-debug] API_REQUEST_START url=${API_BASE_URL}/api/teacher/omr/process`);
    const { status, json } = await postMultipartFile({
      url: `${API_BASE_URL}/api/teacher/omr/process`,
      fileUri: opts.uri,
      fieldName: 'sheet',
      fileName: 'sheet.jpg',
      mimeType: 'image/jpeg',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      parameters: {
        assessmentId: opts.assessmentId,
        section: opts.section,
        manualQuad: opts.manualQuad?.length === 4 ? JSON.stringify(opts.manualQuad) : undefined,
      },
      signal: controller.signal,
    });
    const data = json.data as OmrScanResult | undefined;
    // eslint-disable-next-line no-console
    console.log(`[omr-debug] API_RESPONSE status=${status}`);
    if (status < 200 || status >= 300 || !data) {
      // eslint-disable-next-line no-console
      console.log(`[omr-debug] API_RESPONSE_ERROR httpNotOk=${status < 200 || status >= 300} noData=${!data} message=${json.message || '-'}`);
      return { ok: false, error: json.message || `Failed to scan sheet (API: ${API_BASE_URL})` };
    }
    const d = data;
    // eslint-disable-next-line no-console
    console.log(
      `[omr-debug] API_RESPONSE_HAS_CORRECTED_IMAGE=${Boolean(d.correctedImageUrl)} ` +
        `API_RESPONSE_MISSING_CORNERS=${JSON.stringify(d.missingCorners || [])} ` +
        `API_RESPONSE_ANSWER_COUNT=${d.answeredCount ?? Object.keys(d.answers || {}).length} ` +
        `API_RESPONSE_UNCERTAIN_COUNT=${Array.isArray(d.uncertain) ? d.uncertain.length : 0} ` +
        `API_RESPONSE_STATUS=${d.status ?? '-'} ` +
        `API_RESPONSE_OK=${d.ok} ` +
        `API_RESPONSE_ERROR=${d.error ?? '-'}`,
    );
    return d;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.log(`[omr-debug] EXCEPTION name=${e instanceof Error ? e.name : 'Unknown'} message=${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, error: controller.signal.aborted ? 'Processing timed out. Check your connection and try again.' : e instanceof Error ? e.message : 'Failed to scan sheet' };
  } finally { clearTimeout(timeout); }
}

/**
 * One tick of the live document-detection loop — cheap, no file writes,
 * drives the live polygon overlay and the auto-capture decision. Accepts an
 * AbortSignal so a superseded tick can be cancelled. Never throws — a
 * network hiccup comes back as an 'error' status so the loop keeps going.
 */
export async function teacherDetectLiveOmrSheet(
  uri: string,
  signal?: AbortSignal,
): Promise<OmrLiveDetectionResult> {
  const devError = isLocalDevRequired();
  if (devError) return { ok: false, status: 'error', message: devError };
  try {
    const token = await getToken();
    const { status, json } = await postMultipartFile({
      url: `${API_BASE_URL}/api/teacher/omr/detect-live`,
      fileUri: uri,
      fieldName: 'sheet',
      fileName: 'live.jpg',
      mimeType: 'image/jpeg',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal,
    });
    if (status < 200 || status >= 300) {
      return { ok: false, status: 'error', message: json.message || `HTTP ${status}` };
    }
    const data = json.data as (OmrLiveDetectionResult & { error?: string }) | undefined;
    if (!data) return { ok: false, status: 'error', message: 'Empty response' };
    if (data.ok === false && (data.error || data.message) && !data.status) {
      return { ...data, ok: false, status: 'error', message: data.error || data.message || 'Detection failed' };
    }
    return data;
  } catch (e) {
    // Callers that pass `signal` should check signal.aborted before
    // treating this as a real failure — an aborted fetch lands here too.
    const reason = e instanceof Error ? e.message : 'Detection failed';
    return { ok: false, status: 'error', message: reason };
  }
}

type TeacherSubmitOmrSheetsOpts = {
  assessmentId: string;
  uris: string[];
  classNumber?: string;
  section?: string;
  rollNumbers?: string[];
  /** Per-sheet student answers keyed by question number; graded server-side against the answer key. */
  answersList?: OmrSheetAnswers[];
  programsList?: (string | null | undefined)[];
  testNamesList?: (string | null | undefined)[];
  scanMetaList?: OmrScanMeta[];
  correctedImageUrls?: (string | null | undefined)[];
  /** Shared across chunked uploads so one teacher submit stays one logical batch. */
  batchId?: string;
  onProgress?: (info: { done: number; total: number }) => void;
};

type SubmitChunkOpts = TeacherSubmitOmrSheetsOpts & {
  /** When false, reuse corrected images already stored by /process — no photo upload. */
  attachFiles: boolean;
};

type SubmitErr = Error & {
  alreadyScannedRolls?: string[];
  status?: number;
  partialSheets?: OmrSheetResult[];
  submittedCount?: number;
};

function hasReusableCorrectedUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && /\/uploads\/omr\//i.test(url);
}

function chunkHasReusableImages(opts: Pick<TeacherSubmitOmrSheetsOpts, 'uris' | 'correctedImageUrls'>): boolean {
  const n = opts.uris.length;
  return (
    n > 0 &&
    (opts.correctedImageUrls?.length || 0) === n &&
    (opts.correctedImageUrls || []).every(hasReusableCorrectedUrl)
  );
}

async function teacherSubmitOmrSheetsChunk(
  opts: SubmitChunkOpts,
): Promise<{ batchId: string; sheets: OmrSheetResult[] }> {
  const token = await getToken();
  const parameters: Record<string, string | undefined> = {
    batchId: opts.batchId,
    classNumber: opts.classNumber,
    section: opts.section,
    rollNumbers: opts.rollNumbers?.length ? JSON.stringify(opts.rollNumbers) : undefined,
    answersList: opts.answersList?.length ? JSON.stringify(opts.answersList) : undefined,
    programsList: opts.programsList?.length ? JSON.stringify(opts.programsList) : undefined,
    testNamesList: opts.testNamesList?.length ? JSON.stringify(opts.testNamesList) : undefined,
    scanMetaList: opts.scanMetaList?.length ? JSON.stringify(opts.scanMetaList) : undefined,
    correctedImageUrls: opts.correctedImageUrls?.length
      ? JSON.stringify(opts.correctedImageUrls)
      : undefined,
  };
  const url = `${API_BASE_URL}/api/teacher/omr/assessments/${opts.assessmentId}/sheets`;
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  type SubmitJson = {
    data?: { batchId: string; sheets: OmrSheetResult[] };
    message?: string;
    alreadyScannedRolls?: string[];
  };
  let status: number;
  let json: SubmitJson;
  try {
    if (opts.attachFiles) {
      const uri = opts.uris[0];
      if (!uri) throw new Error('At least one sheet image is required');
      const uploaded = await postMultipartFile({
        url,
        fileUri: uri,
        fieldName: 'sheets',
        fileName: 'sheet-1.jpg',
        mimeType: 'image/jpeg',
        headers,
        parameters,
      });
      status = uploaded.status;
      json = uploaded.json as SubmitJson;
    } else {
      const form = new FormData();
      const compact = compactParams(parameters);
      if (compact) {
        Object.entries(compact).forEach(([key, value]) => form.append(key, value));
      }
      const res = await fetchWithTimeout(url, { method: 'POST', headers, body: form }, 45_000);
      status = res.status;
      json = (await res.json().catch(() => ({}))) as SubmitJson;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Network request failed';
    throw new Error(/abort/i.test(msg) ? 'Request timed out' : msg || 'Network request failed');
  }
  if (status < 200 || status >= 300 || !json.data) {
    const err = new Error(json.message || 'Failed to submit sheets') as SubmitErr;
    err.alreadyScannedRolls = Array.isArray(json.alreadyScannedRolls)
      ? json.alreadyScannedRolls
      : undefined;
    err.status = status;
    throw err;
  }
  return json.data;
}

function isTransientSubmitNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /Network request failed|Failed to fetch|network error|timeout|timed out|aborted/i.test(msg);
}

function isOldBackendNeedsFiles(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err || '');
  return status === 400 && /sheet image is required/i.test(msg);
}

function friendlySubmitError(err: unknown, partial?: { sheets: OmrSheetResult[]; total: number }): SubmitErr {
  if (partial?.sheets.length) {
    const baseMsg = err instanceof Error ? err.message : 'Failed to submit sheets';
    const wrapped = new Error(
      `Uploaded ${partial.sheets.length} of ${partial.total} sheets, then failed (${baseMsg}). Remaining sheets are still on this device — tap Submit again for the rest.`,
    ) as SubmitErr;
    wrapped.partialSheets = partial.sheets;
    wrapped.submittedCount = partial.sheets.length;
    wrapped.status = (err as { status?: number })?.status;
    wrapped.alreadyScannedRolls = (err as { alreadyScannedRolls?: string[] })?.alreadyScannedRolls;
    return wrapped;
  }
  if (isTransientSubmitNetworkError(err)) {
    const wrapped = new Error(
      'Could not reach the server to save grades. Scans are still on this phone — check internet and tap Submit & grade again.',
    ) as SubmitErr;
    wrapped.status = (err as { status?: number })?.status;
    return wrapped;
  }
  return (err instanceof Error ? err : new Error('Failed to submit sheets')) as SubmitErr;
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function submitChunkWithRetries(
  chunkOpts: SubmitChunkOpts,
): Promise<{ batchId: string; sheets: OmrSheetResult[] }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await teacherSubmitOmrSheetsChunk(chunkOpts);
    } catch (e) {
      lastErr = e;
      const status = (e as { status?: number })?.status;
      if (status && status >= 400 && status < 500) throw e;
      if (!isTransientSubmitNetworkError(e) || attempt === 2) break;
      await sleep(700 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Failed to submit sheets');
}

/**
 * Submit scanned sheets. Prefers a small JSON post that reuses images already
 * saved during scan. Falls back to one photo at a time on older backends.
 */
export async function teacherSubmitOmrSheets(
  opts: TeacherSubmitOmrSheetsOpts,
): Promise<{ batchId: string; sheets: OmrSheetResult[] }> {
  const total = opts.uris.length;
  if (!total) {
    throw new Error('At least one sheet image is required');
  }

  const batchId = opts.batchId || `batch_${Date.now()}`;
  const slice = <T,>(arr: T[] | undefined, start: number, end: number): T[] | undefined =>
    arr?.length ? arr.slice(start, end) : undefined;

  const chunkAt = (start: number, end: number, attachFiles: boolean): SubmitChunkOpts => ({
    assessmentId: opts.assessmentId,
    batchId,
    classNumber: opts.classNumber,
    section: opts.section,
    uris: opts.uris.slice(start, end),
    rollNumbers: slice(opts.rollNumbers, start, end),
    answersList: slice(opts.answersList, start, end),
    programsList: slice(opts.programsList, start, end),
    testNamesList: slice(opts.testNamesList, start, end),
    scanMetaList: slice(opts.scanMetaList, start, end),
    correctedImageUrls: slice(opts.correctedImageUrls, start, end),
    attachFiles,
  });

  if (chunkHasReusableImages(opts)) {
    try {
      const part = await submitChunkWithRetries(chunkAt(0, total, false));
      opts.onProgress?.({ done: total, total });
      return { batchId: part.batchId || batchId, sheets: part.sheets || [] };
    } catch (e) {
      if (!isOldBackendNeedsFiles(e)) throw friendlySubmitError(e);
    }
  }

  const allSheets: OmrSheetResult[] = [];
  for (let start = 0; start < total; start += 1) {
    const end = start + 1;
    try {
      const part = await submitChunkWithRetries(chunkAt(start, end, true));
      allSheets.push(...(part.sheets || []));
      opts.onProgress?.({ done: end, total });
    } catch (e) {
      throw friendlySubmitError(e, { sheets: allSheets, total });
    }
  }

  return { batchId, sheets: allSheets };
}

export async function teacherListOmrResults(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrSheetResult[]> {
  const q = new URLSearchParams();
  if (params?.classNumber) q.set('classNumber', params.classNumber);
  if (params?.section) q.set('section', params.section);
  const qs = q.toString();
  const res = await apiFetch(
    `/api/teacher/omr/assessments/${assessmentId}/results${qs ? `?${qs}` : ''}`,
    { cache: 'no-store' },
  );
  if (!res.ok) throw new Error(res.message || 'Failed to load results');
  return unwrapApiRows<OmrSheetResult>(res.data);
}

export async function adminListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/admin/omr/assessments');
  if (!res.ok) throw new Error(res.message || 'Failed to load assessments');
  return unwrapApiRows<OmrAssessment>(res.data).map((r) => ({ ...r, id: idOf(r) }));
}

export async function adminListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  const res = await apiFetch(`/api/admin/omr/assessments/${assessmentId}/results`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to load results');
  return unwrapApiRows<OmrSheetResult>(res.data);
}

export async function studentListOmrResults(): Promise<OmrSheetResult[]> {
  const res = await apiFetch('/api/student/omr/results');
  if (!res.ok) throw new Error(res.message || 'Failed to load results');
  return unwrapApiRows<OmrSheetResult>(res.data);
}

export async function studentListOmrAssessments(): Promise<OmrAssessment[]> {
  const res = await apiFetch('/api/student/omr/assessments');
  if (!res.ok) throw new Error(res.message || 'Failed to load assessments');
  return unwrapApiRows<OmrAssessment>(res.data).map((r) => ({ ...r, id: idOf(r) }));
}

function leaderboardQuery(params?: { classNumber?: string; section?: string }): string {
  const q = new URLSearchParams();
  if (params?.classNumber) q.set('classNumber', params.classNumber);
  if (params?.section) q.set('section', params.section);
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

function normalizeOmrLeaderboard(payload: unknown): OmrLeaderboard {
  const data = unwrapApiData<OmrLeaderboard>(payload);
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
  if (!res.ok) throw new Error(res.message || 'Failed to load leaderboard');
  return normalizeOmrLeaderboard(res.data);
}

export async function teacherGetOmrLeaderboard(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrLeaderboard> {
  const res = await apiFetch(
    `/api/teacher/omr/assessments/${assessmentId}/leaderboard${leaderboardQuery(params)}`,
  );
  if (!res.ok) throw new Error(res.message || 'Failed to load leaderboard');
  return normalizeOmrLeaderboard(res.data);
}

export async function studentGetOmrLeaderboard(
  assessmentId: string,
  params?: { classNumber?: string; section?: string },
): Promise<OmrLeaderboard> {
  const res = await apiFetch(
    `/api/student/omr/assessments/${assessmentId}/leaderboard${leaderboardQuery(params)}`,
  );
  if (!res.ok) throw new Error(res.message || 'Failed to load leaderboard');
  return normalizeOmrLeaderboard(res.data);
}

export async function adminGetOmrSchoolSummary(): Promise<OmrSchoolSummary> {
  const res = await apiFetch('/api/admin/omr/school-summary');
  if (!res.ok) throw new Error(res.message || 'Failed to load school summary');
  const data = unwrapApiData<OmrSchoolSummary>(res.data);
  if (!data) throw new Error('Failed to load school summary');
  return {
    ...data,
    assessments: Array.isArray(data.assessments) ? data.assessments : [],
  };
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

export async function teacherListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await apiFetch('/api/teacher/omr/test-reports');
  if (!res.ok) throw new Error(res.message || 'Failed to load test reports');
  return unwrapApiRows<OmrTestReportGroup>(res.data);
}

export async function teacherGetOmrTestReport(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
): Promise<OmrTestReport> {
  const res = await apiFetch(`/api/teacher/omr/test-report${testReportQuery(group)}`);
  if (!res.ok) throw new Error(res.message || 'Failed to load test report');
  const data = unwrapApiData<OmrTestReport>(res.data);
  if (!data) throw new Error('Failed to load test report');
  return { ...data, rows: Array.isArray(data.rows) ? data.rows : [] };
}

export async function adminListOmrTestReports(): Promise<OmrTestReportGroup[]> {
  const res = await apiFetch('/api/admin/omr/test-reports');
  if (!res.ok) throw new Error(res.message || 'Failed to load test reports');
  return unwrapApiRows<OmrTestReportGroup>(res.data);
}

export async function adminGetOmrTestReport(
  group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
): Promise<OmrTestReport> {
  const res = await apiFetch(`/api/admin/omr/test-report${testReportQuery(group)}`);
  if (!res.ok) throw new Error(res.message || 'Failed to load test report');
  const data = unwrapApiData<OmrTestReport>(res.data);
  if (!data) throw new Error('Failed to load test report');
  return { ...data, rows: Array.isArray(data.rows) ? data.rows : [] };
}

export type OmrJob = {
  id: string; sessionId: string; captureId: string;
  updatedAt?: string;
  state: 'CAPTURED' | 'QUEUED' | 'PROCESSING' | 'VALIDATING' | 'COMPLETED' | 'NEEDS_REVIEW' | 'FAILED';
  progress: number; stage: string; result?: OmrScanResult; error?: string;
  timings?: Record<string, number>;
};
async function omrJobRequest<T>(route: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`${API_BASE_URL}/api/teacher/omr/jobs${route}`, {
      ...init, signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const json = await response.json();
    if (!response.ok) throw new Error(json.message || `Job request failed (${response.status})`);
    return json.data as T;
  } finally { clearTimeout(timeout); }
}
export async function enqueueOmrJob(opts: {
  uri: string;
  sessionId: string;
  captureId: string;
  assessmentId?: string;
  section?: string;
  manualQuad?: number[][];
}): Promise<OmrJob> {
  const token = await getToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const { status, json } = await postMultipartFile({
      url: `${API_BASE_URL}/api/teacher/omr/jobs`,
      fileUri: opts.uri,
      fieldName: 'sheet',
      fileName: 'sheet.jpg',
      mimeType: 'image/jpeg',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      parameters: {
        sessionId: opts.sessionId,
        captureId: opts.captureId,
        assessmentId: opts.assessmentId,
        section: opts.section,
        manualQuad: opts.manualQuad ? JSON.stringify(opts.manualQuad) : undefined,
      },
      signal: controller.signal,
    });
    if (status < 200 || status >= 300) {
      throw new Error(json.message || `Job request failed (${status})`);
    }
    return json.data as OmrJob;
  } finally {
    clearTimeout(timeout);
  }
}
export function listOmrJobs(sessionId: string, ids?: string[]): Promise<OmrJob[]> {
  return omrJobRequest(`?sessionId=${encodeURIComponent(sessionId)}${ids?.length ? `&ids=${encodeURIComponent(ids.join(','))}` : ''}`);
}
export function retryOmrJob(id: string): Promise<OmrJob> {
  return omrJobRequest(`/${encodeURIComponent(id)}/retry`, { method: 'POST' });
}

export type OmrRosterStudent = { rollNumber: string; studentName: string; classNumber: string; section: string; programme: string };
export async function teacherGetOmrRoster(): Promise<OmrRosterData> {
  const result = await apiFetch('/api/teacher/omr/roster');
  if (!result.ok) throw new Error(result.message || 'Could not load student list');
  const data = unwrapApiData<OmrRosterData>(result.data);
  if (!data) throw new Error('Student list response is missing');
  return data;
}
export async function teacherImportOmrRoster(file: { uri: string; name: string; mimeType?: string }, preview: boolean, state: string, version?: number, revision?: string): Promise<OmrRosterData> {
  const token = await getToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  let result: { status: number; json: MultipartJson };
  if (Platform.OS === 'web') {
    const body = new FormData();
    body.append('file', await (await fetch(file.uri)).blob(), file.name);
    body.append('preview', String(preview)); body.append('state', state);
    if (version !== undefined) body.append('version', String(version));
    if (revision !== undefined) body.append('revision', revision);
    const response = await fetchWithTimeout(`${API_BASE_URL}/api/teacher/omr/roster`, { method: 'POST', headers, body });
    result = { status: response.status, json: await response.json() };
  } else result = await postMultipartFile({ url: `${API_BASE_URL}/api/teacher/omr/roster`, fileUri: file.uri,
    fieldName: 'file', fileName: file.name, mimeType: file.mimeType || 'application/octet-stream',
    headers, parameters: { preview: String(preview), state, version: version === undefined ? undefined : String(version), revision } });
  if (result.status < 200 || result.status >= 300) throw new Error(result.json.message || 'Could not import student list');
  return result.json.data as OmrRosterData;
}
export type OmrRosterData = { schoolName: string; linkedSchoolName?: string; state: string; students: OmrRosterStudent[];
  count?: number; totalStudents?: number; updatedResults?: number; version?: number; revision?: string };

export type OmrRosterSummary = { schoolAdminId: string; schoolName: string; linkedSchoolName: string; schoolCode: string;
  state: string; sourceFileName: string; uploadedByName: string; updatedByName: string;
  uploadedAt?: string; updatedAt?: string; version: number; revision: string; count: number };
export type ManagedOmrRoster = OmrRosterSummary & { students: OmrRosterStudent[] };
const rosterAdminUrl = (schoolId: string) => `${SA}/omr/rosters/${encodeURIComponent(schoolId)}`;
async function rosterRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const result = await saFetch<T>(path, options);
  if (!result.ok) throw new Error(result.message || 'Could not manage uploaded list');
  return result.data;
}
export const saListOmrRosters = () => rosterRequest<OmrRosterSummary[]>(`${SA}/omr/rosters`);
export const saGetOmrRoster = (schoolId: string) => rosterRequest<ManagedOmrRoster>(rosterAdminUrl(schoolId));
export const saUpdateOmrRoster = (roster: ManagedOmrRoster) => rosterRequest<ManagedOmrRoster>(rosterAdminUrl(roster.schoolAdminId), {
  method: 'PUT', body: JSON.stringify({ version: roster.version, revision: roster.revision, schoolName: roster.schoolName, state: roster.state, students: roster.students }),
});
export const saDeleteOmrRoster = (schoolId: string, version: number, revision: string) => rosterRequest(rosterAdminUrl(schoolId), {
  method: 'DELETE', body: JSON.stringify({ version, revision }),
});
export async function saImportOmrRoster(schoolId: string, file: { uri: string; name: string; mimeType?: string }, preview: boolean,
  state: string, version: number, revision: string): Promise<ManagedOmrRoster> {
  const token = await getToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const url = `${API_BASE_URL}${rosterAdminUrl(schoolId)}/import`;
  let result: { status: number; json: MultipartJson };
  if (Platform.OS === 'web') {
    const body = new FormData();
    body.append('file', await (await fetch(file.uri)).blob(), file.name);
    body.append('preview', String(preview)); body.append('state', state); body.append('version', String(version));
    body.append('revision', revision);
    const response = await fetchWithTimeout(url, { method: 'POST', headers, body });
    result = { status: response.status, json: await response.json() };
  } else result = await postMultipartFile({ url, fileUri: file.uri, fieldName: 'file', fileName: file.name,
    mimeType: file.mimeType || 'application/octet-stream', headers, parameters: { preview: String(preview), state, version: String(version), revision } });
  if (result.status < 200 || result.status >= 300) throw new Error(result.json.message || 'Could not import student list');
  return result.json.data as ManagedOmrRoster;
}
export type OmrSchoolRank = { schoolAdminId: string; schoolName: string; state?: string | null;
  rankNational: number | null; rankState: number | null; stateRankReleased?: boolean;
  nationalRankReleased?: boolean; averagePercentage: number; sheetsCount: number };
/** Matching key for roll numbers: children bubble "8", "08" or "008" for the same roll, so
 * digit-only rolls compare without leading zeros (same rule as the backend's rosterRollKey). */
export function omrRollKey(value: string | null | undefined): string {
  const roll = String(value ?? '').trim().toUpperCase();
  return /^\d+$/.test(roll) ? roll.replace(/^0+(?=\d)/, '') : roll;
}

export function omrStudentLabel(student: { studentName?: string | null; rollNumber?: string | null }): string {
  return [student.rollNumber ? `Roll ${student.rollNumber}` : null, student.studentName || 'Name not matched'].filter(Boolean).join(' — ');
}
