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

export type OmrAssessment = {
  id: string;
  _id?: string;
  name: string;
  productCode: string;
  productName?: string;
  classNumber: string;
  subject: string;
  examName?: string;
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
  classNumber?: string;
  section?: string;
  imageUrl: string;
  answers?: Record<string, string[]>;
  status: 'pending' | 'processed' | 'error' | 'manual';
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
  } | null;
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

export async function teacherSubmitOmrSheets(opts: {
  assessmentId: string;
  uris: string[];
  classNumber?: string;
  section?: string;
  rollNumbers?: string[];
  /** Per-sheet student answers keyed by question number; graded server-side against the answer key. */
  answersList?: OmrSheetAnswers[];
}): Promise<{ batchId: string; sheets: OmrSheetResult[] }> {
  const token = await getToken();
  const form = new FormData();
  if (opts.classNumber) form.append('classNumber', opts.classNumber);
  if (opts.section) form.append('section', opts.section);
  if (opts.rollNumbers?.length) form.append('rollNumbers', JSON.stringify(opts.rollNumbers));
  if (opts.answersList?.length) form.append('answersList', JSON.stringify(opts.answersList));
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
