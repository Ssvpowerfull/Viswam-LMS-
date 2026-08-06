import { saFetch } from '@/src/lib/super-admin/fetch';
import { apiFetch, API_BASE_URL, getToken, unwrapApiRows } from '@/src/lib/api';

const SA = '/api/super-admin';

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
  id: string;
  assessmentId: string;
  rollNumber?: string;
  studentName?: string;
  studentFound?: boolean;
  classNumber?: string;
  section?: string;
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
  batchId?: string;
  createdAt?: string;
  assessment?: {
    name?: string;
    productCode?: string;
    classNumber?: string;
    subject?: string;
    examDate?: string;
    totalMarks?: number;
    questions?: OmrQuestion[];
  } | null;
};

/** Result of scanning a single captured sheet, before it's submitted. */
export type OmrScanResult = {
  ok: boolean;
  error?: string;
  aligned?: boolean;
  rollNumber?: string;
  rollNumberComplete?: boolean;
  rollNumberConfidence?: number;
  rollNumberAmbiguousPositions?: number[];
  program?: string | null;
  programConfidence?: number;
  testName?: string | null;
  testNameConfidence?: number;
  answers?: OmrSheetAnswers;
  /** Per-question decode detail (status, confidence, per-bubble scores). */
  answerDetails?: Record<
    string,
    {
      status: 'answered' | 'blank' | 'multi';
      confidence: number;
      threshold?: number;
      marked: string[];
      bubbles: Record<string, { fillRatio: number; darkness: number; confidence: number }>;
    }
  >;
  answeredCount?: number;
  multiMarkedQuestions?: number[];
  skippedQuestions?: number[];
  /** Overall sheet decode confidence (0..1). Scans below the server minimum are rejected. */
  scanConfidence?: number;
  questionConfidenceMean?: number;
  warnings?: string[];
  assessmentProgram?: string | null;
  assessmentTestName?: string | null;
  programMismatch?: boolean;
  testNameMismatch?: boolean;
  /** Perspective-corrected sheet image saved server-side during the scan. */
  correctedImageUrl?: string;
  /** null = roll number wasn't clear enough to look up; false = looked up, no match. */
  studentFound?: boolean | null;
  studentName?: string | null;
};

/** One tick of the live auto-capture polling loop — no bubble read, just
 * "is a sheet visible / are the corner marks found / focus & lighting ok". */
export type OmrQuickCheckStage = {
  id: string;
  label: string;
  pass: boolean;
  detail?: string;
};

export type OmrQuickCheckOverlay = {
  imageWidth?: number;
  imageHeight?: number;
  /** Normalized 0..1 quad corners [tl,tr,br,bl]. */
  documentQuad?: number[][] | null;
  perspectiveQuad?: number[][] | null;
  cornerMarkers?: Array<{
    id: string;
    x: number;
    y: number;
    found: boolean;
    detectedX?: number;
    detectedY?: number;
  }>;
};

export type OmrQuickCheckResult = {
  ok: boolean;
  status?:
    | 'searching'
    | 'too-far'
    | 'no-corners'
    | 'partial'
    | 'dark'
    | 'glare'
    | 'blurry'
    | 'quality-low'
    | 'ready'
    | 'error';
  message?: string;
  sheetDetected?: boolean;
  cornersFound?: string[];
  missingCorners?: string[];
  blurVariance?: number;
  brightness?: number;
  fillFraction?: number;
  qualityScores?: Record<string, number | boolean | number[] | null>;
  /** First failing pipeline stage id, if any. */
  blockingStage?: string | null;
  stages?: OmrQuickCheckStage[];
  overlay?: OmrQuickCheckOverlay;
  /** Adobe Scan–style perspective-cropped sheet (flat JPEG on the server). */
  croppedImageUrl?: string;
  croppedImageSaved?: boolean;
  diagnostics?: {
    document?: Record<string, unknown>;
    corners?: Record<string, unknown>;
  };
};

function idOf(row: Partial<OmrAssessment> | null | undefined): string {
  return String(row?.id || row?._id || '');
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
  const form = new FormData();
  form.append('file', {
    uri: opts.fileUri,
    name: opts.fileName || 'answer-key.csv',
    type: 'text/csv',
  } as unknown as Blob);
  const http = await fetch(`${API_BASE_URL}${SA}/omr/assessments/${id}/answer-key`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  const json = (await http.json().catch(() => ({}))) as { data?: OmrAssessment; message?: string };
  if (!http.ok || !json.data) throw new Error(json.message || 'Failed to import answer key');
  return { ...json.data, id: idOf(json.data) };
}

export async function saUploadOmrQuestionPaper(
  id: string,
  fileUri: string,
  fileName: string,
  mimeType?: string,
): Promise<OmrAssessment> {
  const token = await getToken();
  const form = new FormData();
  form.append('file', {
    uri: fileUri,
    name: fileName,
    type: mimeType || 'application/octet-stream',
  } as unknown as Blob);
  const http = await fetch(`${API_BASE_URL}${SA}/omr/assessments/${id}/question-paper`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  const json = (await http.json().catch(() => ({}))) as { data?: OmrAssessment; message?: string };
  if (!http.ok || !json.data) throw new Error(json.message || 'Failed to upload paper');
  return { ...json.data, id: idOf(json.data) };
}

export async function saListOmrResults(assessmentId: string): Promise<OmrSheetResult[]> {
  const res = await saFetch<OmrSheetResult[]>(`${SA}/omr/assessments/${assessmentId}/results`);
  if (!res.ok) throw new Error(res.message || 'Failed to list results');
  return res.data || [];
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
  rollNumberConfidence?: number;
  programConfidence?: number;
  testNameConfidence?: number;
  scanConfidence?: number;
  warnings?: string[];
};

/** Scans a single freshly-captured sheet photo and returns the detected
 * roll number / program / test name / answers for review before submit.
 * Never throws on a bad/unreadable scan — check `ok` on the result. */
export async function teacherScanOmrSheetPreview(opts: {
  uri: string;
  assessmentId?: string;
  /** Set only for live camera captures — triggers camera-prep before OMR.
   * Gallery / Select photos must omit this so upload recognition is unchanged. */
  source?: 'camera';
}): Promise<OmrScanResult> {
  try {
    if (
      typeof __DEV__ !== 'undefined' &&
      __DEV__ &&
      process.env.EXPO_PUBLIC_FORCE_REMOTE_API !== '1' &&
      /68\.183\.90\.4|206\.189\.179\.75/.test(API_BASE_URL)
    ) {
      return {
        ok: false,
        error: `OMR needs your local PC API, not production. Restart Metro: npx expo start -c  (now: ${API_BASE_URL})`,
      };
    }
    const token = await getToken();
    const form = new FormData();
    if (opts.assessmentId) form.append('assessmentId', opts.assessmentId);
    if (opts.source === 'camera') form.append('source', 'camera');
    form.append('sheet', {
      uri: opts.uri,
      name: 'sheet.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);
    const res = await fetch(`${API_BASE_URL}/api/teacher/omr/scan-preview`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { data?: OmrScanResult; message?: string };
    if (!res.ok || !json.data) {
      return { ok: false, error: json.message || `Failed to scan sheet (API: ${API_BASE_URL})` };
    }
    return json.data;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Failed to scan sheet' };
  }
}

/** One tick of the live auto-capture polling loop. Cheap/fast — no bubble
 * read. Never throws; a network hiccup just comes back as an 'error' status
 * so the polling loop can keep going instead of crashing the camera. */
export async function teacherQuickCheckOmrSheet(uri: string): Promise<OmrQuickCheckResult> {
  try {
    if (
      typeof __DEV__ !== 'undefined' &&
      __DEV__ &&
      process.env.EXPO_PUBLIC_FORCE_REMOTE_API !== '1' &&
      /68\.183\.90\.4|206\.189\.179\.75/.test(API_BASE_URL)
    ) {
      return {
        ok: false,
        status: 'error',
        message:
          `OMR needs your local PC API, not production. Restart Metro: npx expo start -c  (now: ${API_BASE_URL})`,
      };
    }
    const token = await getToken();
    const form = new FormData();
    form.append('sheet', {
      uri,
      name: 'check.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);
    const res = await fetch(`${API_BASE_URL}/api/teacher/omr/quick-check`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as {
      data?: OmrQuickCheckResult & { error?: string };
      message?: string;
    };
    if (!res.ok) {
      const detail = json.message || `HTTP ${res.status}`;
      return {
        ok: false,
        status: 'error',
        message: `OMR check failed (${detail}). API: ${API_BASE_URL}`,
      };
    }
    const data = json.data;
    if (!data) {
      return {
        ok: false,
        status: 'error',
        message: `OMR check returned empty data. API: ${API_BASE_URL}`,
      };
    }
    // Python scanner soft-failure: { ok:false, error } without a camera status
    if (data.ok === false && (data.error || data.message) && !data.status) {
      return {
        ...data,
        ok: false,
        status: 'error',
        message: data.error || data.message || 'OMR scanner failed',
      };
    }
    return data;
  } catch (e) {
    const reason = e instanceof Error ? e.message : 'Check failed';
    return {
      ok: false,
      status: 'error',
      message: `Cannot reach OMR API (${reason}). API: ${API_BASE_URL}`,
    };
  }
}

/** One tick of the LIVE camera framing loop (fired ~every 750ms while
 * idling, before any full-res capture) — a cheaper cousin of
 * teacherQuickCheckOmrSheet: no crop is ever produced server-side, this is
 * purely for live status text + the live quad overlay. Accepts an
 * AbortSignal so the caller can cancel a slow response once a newer peek
 * supersedes it. Never throws — an aborted or failed request just comes
 * back as an 'error' status so the loop can keep going; callers should
 * check `e.name === 'AbortError'`-style signals via the signal itself
 * before acting on an 'error' status from an aborted call. */
export async function teacherPeekOmrSheet(
  uri: string,
  signal?: AbortSignal,
): Promise<OmrQuickCheckResult> {
  try {
    if (
      typeof __DEV__ !== 'undefined' &&
      __DEV__ &&
      process.env.EXPO_PUBLIC_FORCE_REMOTE_API !== '1' &&
      /68\.183\.90\.4|206\.189\.179\.75/.test(API_BASE_URL)
    ) {
      return {
        ok: false,
        status: 'error',
        message:
          `OMR needs your local PC API, not production. Restart Metro: npx expo start -c  (now: ${API_BASE_URL})`,
      };
    }
    const token = await getToken();
    const form = new FormData();
    form.append('sheet', {
      uri,
      name: 'peek.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);
    const res = await fetch(`${API_BASE_URL}/api/teacher/omr/peek`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
      signal,
    });
    const json = (await res.json().catch(() => ({}))) as {
      data?: OmrQuickCheckResult & { error?: string };
      message?: string;
    };
    if (!res.ok) {
      const detail = json.message || `HTTP ${res.status}`;
      return { ok: false, status: 'error', message: `OMR peek failed (${detail})` };
    }
    const data = json.data;
    if (!data) {
      return { ok: false, status: 'error', message: 'OMR peek returned empty data' };
    }
    if (data.ok === false && (data.error || data.message) && !data.status) {
      return {
        ...data,
        ok: false,
        status: 'error',
        message: data.error || data.message || 'OMR peek failed',
      };
    }
    return data;
  } catch (e) {
    // Callers that pass `signal` should check signal.aborted before treating
    // this as a real failure — an aborted fetch lands here too.
    const reason = e instanceof Error ? e.message : 'Peek failed';
    return { ok: false, status: 'error', message: `OMR peek error (${reason})` };
  }
}

export async function teacherSubmitOmrSheets(opts: {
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
}): Promise<{ batchId: string; sheets: OmrSheetResult[] }> {
  const token = await getToken();
  const form = new FormData();
  if (opts.classNumber) form.append('classNumber', opts.classNumber);
  if (opts.section) form.append('section', opts.section);
  if (opts.rollNumbers?.length) form.append('rollNumbers', JSON.stringify(opts.rollNumbers));
  if (opts.answersList?.length) form.append('answersList', JSON.stringify(opts.answersList));
  if (opts.programsList?.length) form.append('programsList', JSON.stringify(opts.programsList));
  if (opts.testNamesList?.length) form.append('testNamesList', JSON.stringify(opts.testNamesList));
  if (opts.scanMetaList?.length) form.append('scanMetaList', JSON.stringify(opts.scanMetaList));
  if (opts.correctedImageUrls?.length) {
    form.append('correctedImageUrls', JSON.stringify(opts.correctedImageUrls));
  }
  opts.uris.forEach((uri, i) => {
    form.append('sheets', {
      uri,
      name: `sheet-${i + 1}.jpg`,
      type: 'image/jpeg',
    } as unknown as Blob);
  });
  const res = await fetch(
    `${API_BASE_URL}/api/teacher/omr/assessments/${opts.assessmentId}/sheets`,
    {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    data?: { batchId: string; sheets: OmrSheetResult[] };
    message?: string;
  };
  if (!res.ok || !json.data) throw new Error(json.message || 'Failed to submit sheets');
  return json.data;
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
  const res = await apiFetch(`/api/admin/omr/assessments/${assessmentId}/results`);
  if (!res.ok) throw new Error(res.message || 'Failed to load results');
  return unwrapApiRows<OmrSheetResult>(res.data);
}

export async function studentListOmrResults(): Promise<OmrSheetResult[]> {
  const res = await apiFetch('/api/student/omr/results');
  if (!res.ok) throw new Error(res.message || 'Failed to load results');
  return unwrapApiRows<OmrSheetResult>(res.data);
}
