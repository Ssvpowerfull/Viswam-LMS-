import { API_BASE_URL, apiFetch, resolveLargeUploadApiBaseUrl } from '@/lib/api-config';

export type ExamType = 'weekend' | 'mains' | 'advanced' | 'practice';
export type ExamSubject = string;
export type QuestionType = 'mcq' | 'multiple' | 'integer' | 'fill_blank' | 'descriptive';

export type ExamQuestion = {
  _id: string;
  questionText?: string;
  questionImage?: string | null;
  questionImages?: string[];
  questionType: QuestionType;
  options?: Array<{ text: string; image?: string; isCorrect?: boolean; _id?: string }>;
  correctAnswer?: unknown;
  marks: number;
  negativeMarks?: number;
  explanation?: string;
  subject?: ExamSubject | string;
  chapter?: string;
  difficulty?: string;
};

export type Exam = {
  _id: string;
  title: string;
  description?: string;
  examType: ExamType;
  productCode?: string;
  classNumber?: string;
  assignedClasses?: string[];
  subject?: string;
  subjects?: ExamSubject[];
  maxAttempts: number;
  duration: number;
  totalQuestions: number;
  totalMarks: number;
  instructions?: string;
  isActive?: boolean;
  startDate: string;
  endDate: string;
  paperUrl?: string;
  board: string;
  targetSchools?: Array<{ _id: string; schoolName?: string; fullName?: string } | string>;
  isSchoolSpecific?: boolean;
  audienceMode?: 'all' | 'state' | 'zone' | 'schools';
  targetStates?: string[];
  targetZones?: string[];
  isBoardSpecific?: boolean;
  isAllBoards?: boolean;
  questions?: ExamQuestion[];
  createdAt?: string;
};

export type ExamResult = {
  _id: string;
  examId: string;
  examTitle: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  unattempted: number;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  timeTaken: number;
  attemptNumber?: number;
  completedAt: string;
  pendingManual?: number;
  evaluationStatus?: 'complete' | 'pending_manual';
  answers?: Record<string, unknown>;
  subjectWiseScore?: Record<string, { correct: number; total: number; marks: number }>;
  questionAnalytics?: Array<{
    questionId?: string;
    index?: number;
    subject?: string;
    chapter?: string;
    difficulty?: string;
    status?: 'correct' | 'wrong' | 'not_answered';
    isCorrect?: boolean;
    timeTaken?: number;
  }>;
};

export type ExamRanking = {
  resultId?: string;
  examId: string;
  examTitle: string;
  attemptNumber?: number;
  rank: number;
  totalStudents: number;
  percentile: number;
  percentage: number;
  obtainedMarks: number;
  totalMarks: number;
  completedAt: string;
};

export type CreateExamInput = {
  title: string;
  description?: string;
  examType: ExamType;
  productCode: string;
  assignedClasses: string[];
  subjects: ExamSubject[];
  maxAttempts: number;
  duration: number;
  totalQuestions: number;
  totalMarks: number;
  instructions?: string;
  startDate: string;
  endDate: string;
  board: string;
  targetSchools?: string[];
  isSchoolSpecific?: boolean;
  isAllBoards?: boolean;
  audienceMode?: 'all' | 'state' | 'zone' | 'schools';
  targetStates?: string[];
  targetZones?: string[];
};

export type AddQuestionInput = {
  questionText?: string;
  questionImage?: string;
  questionImages?: string[];
  questionType: QuestionType;
  options?: Array<{ text: string; image?: string; isCorrect?: boolean }>;
  correctAnswer: string | number | string[];
  marks: number;
  negativeMarks?: number;
  explanation?: string;
  subject: ExamSubject;
  chapter?: string;
  difficulty?: string;
};

export const EXAM_TYPES: { value: ExamType; label: string }[] = [
  { value: 'mains', label: 'Mains' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'weekend', label: 'Weekend' },
  { value: 'practice', label: 'Practice' },
];

/** Stable exam subject id from a catalog name (Mathematics → maths). */
export function examSubjectKey(name: string): string {
  const compact = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  if (compact === 'math' || compact === 'maths' || compact === 'mathematics') return 'maths';
  if (compact === 'physics') return 'physics';
  if (compact === 'chemistry') return 'chemistry';
  if (compact === 'biology') return 'biology';
  return compact.slice(0, 40);
}

export const EXAM_SUBJECTS: { value: ExamSubject; label: string }[] = [
  { value: 'maths', label: 'Maths' },
  { value: 'physics', label: 'Physics' },
  { value: 'chemistry', label: 'Chemistry' },
  { value: 'biology', label: 'Biology' },
];

export const EXAM_BOARDS = [
  'CBSE',
  'SSC',
  'ICSE',
  'IB',
  'CAMBRIDGE',
  'STATE',
  'ASLI_EXCLUSIVE_SCHOOLS',
] as const;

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

// ─── Super Admin ───────────────────────────────────────────────────────────

export async function fetchSuperAdminExams(): Promise<Exam[]> {
  const res = await apiFetch('/api/super-admin/exams');
  return parseJson<Exam[]>(res);
}

export async function fetchSuperAdminExam(examId: string): Promise<Exam> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`);
  return parseJson<Exam>(res);
}

export async function createExam(input: CreateExamInput): Promise<Exam> {
  const res = await apiFetch('/api/super-admin/exams', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      classNumber: input.assignedClasses[0],
      subject: input.subjects[0],
    }),
  });
  return parseJson<Exam>(res);
}

export async function updateExam(examId: string, input: Partial<CreateExamInput>): Promise<Exam> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return parseJson<Exam>(res);
}

export async function deleteExam(examId: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`, { method: 'DELETE' });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message || 'Failed to delete exam');
  }
}

export async function fetchExamQuestions(examId: string): Promise<ExamQuestion[]> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions`);
  return parseJson<ExamQuestion[]>(res);
}

export async function addExamQuestion(examId: string, input: AddQuestionInput): Promise<ExamQuestion> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseJson<ExamQuestion>(res);
}

export async function deleteExamQuestion(examId: string, questionId: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions/${questionId}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message || 'Failed to delete question');
  }
}

export type BulkUploadResult = {
  created?: number;
  count?: number;
  skippedSubjects?: number;
  importSubjects?: string[];
  errors?: string[];
  message?: string;
};

export async function bulkUploadExamQuestions(
  examId: string,
  file: File,
  opts?: { importSubjects?: string[] },
): Promise<BulkUploadResult> {
  if (!opts?.importSubjects?.length) {
    throw new Error('Select at least one subject to import from the CSV.');
  }
  const form = new FormData();
  form.append('importSubjects', opts.importSubjects.join(','));
  form.append('file', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/exams/${examId}/questions/bulk-upload`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { message?: string }).message || `Upload failed (${res.status})`);
  }
  const payload = body as {
    created?: number;
    data?: unknown[];
    skippedSubjects?: number;
    importSubjects?: string[];
    errors?: string[];
    message?: string;
  };
  const created =
    payload.created ?? (Array.isArray(payload.data) ? payload.data.length : undefined);
  return {
    created,
    count: created,
    skippedSubjects: payload.skippedSubjects,
    importSubjects: payload.importSubjects,
    errors: payload.errors,
    message: payload.message,
  };
}

export async function convertPdfToQuestions(examId: string, file: File): Promise<{ count?: number }> {
  const form = new FormData();
  form.append('file', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/exams/${examId}/questions/pdf-convert`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  return parseJson(res);
}

export async function uploadQuestionImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('image', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/upload-question-image`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  const data = await parseJson<{ url?: string; imageUrl?: string }>(res);
  return data.url || data.imageUrl || '';
}

export type SchoolAdminOption = {
  _id: string;
  id?: string;
  schoolName?: string;
  fullName?: string;
  name?: string;
  email?: string;
  state?: string;
  schoolDetails?: {
    state?: string;
    area?: string;
    district?: string;
    city?: string;
  };
};

function normalizeSchoolAdminOption(
  raw: SchoolAdminOption & { id?: string; name?: string },
): SchoolAdminOption {
  const _id = String(raw._id || raw.id || '').trim();
  return {
    ...raw,
    _id,
    schoolName: raw.schoolName || raw.name,
    fullName: raw.fullName || raw.name,
  };
}

export async function fetchSchoolAdmins(): Promise<SchoolAdminOption[]> {
  const res = await apiFetch('/api/super-admin/admins');
  const data = await parseJson<SchoolAdminOption[] | { admins?: SchoolAdminOption[] }>(res);
  const rows = Array.isArray(data) ? data : data.admins || [];
  return rows.map(normalizeSchoolAdminOption).filter((s) => s._id);
}

// ─── Student ───────────────────────────────────────────────────────────────

export async function fetchStudentExams(): Promise<Exam[]> {
  const res = await apiFetch('/api/student/exams');
  return parseJson<Exam[]>(res);
}

export async function fetchStudentExam(examId: string): Promise<Exam> {
  const res = await apiFetch(`/api/student/exams/${examId}`);
  return parseJson<Exam>(res);
}

export async function fetchStudentExamResults(): Promise<ExamResult[]> {
  const res = await apiFetch('/api/student/exam-results');
  return parseJson<ExamResult[]>(res);
}

export type SubmitExamInput = {
  examId: string;
  examTitle: string;
  timeTaken: number;
  answers: Record<string, string | string[] | number>;
  questionTimings?: Record<string, number>;
};

export type SubmitExamResponse = ExamResult & { questions?: ExamQuestion[] };

export type ExamDraft = {
  answers: Record<string, string | string[]>;
  questionTimings?: Record<string, number>;
  startedAt: string;
  remainingSeconds: number;
};

export async function fetchExamDraft(examId: string): Promise<ExamDraft | null> {
  const res = await apiFetch(`/api/student/exam-drafts/${examId}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { message?: string }).message || 'Could not load saved answers');
  return ((body as { data?: ExamDraft | null }).data ?? null) as ExamDraft | null;
}

export async function saveExamDraft(input: {
  examId: string;
  answers: Record<string, string | string[] | number>;
  questionTimings?: Record<string, number>;
}): Promise<{ remainingSeconds: number; startedAt: string }> {
  const res = await apiFetch(`/api/student/exam-drafts/${input.examId}`, {
    method: 'PUT',
    body: JSON.stringify({ answers: input.answers, questionTimings: input.questionTimings }),
  });
  return parseJson(res);
}

export type ExamReportRow = {
  key: string;
  label: string;
  className?: string;
  school?: string;
  programme?: string;
  attempts: number;
  students: number;
  averagePercentage: number;
  obtainedMarks: number;
  totalMarks: number;
  pendingManual: number;
};

export async function fetchExamPerformanceReport(groupBy: 'student' | 'class' | 'school' | 'programme') {
  const res = await apiFetch(`/api/super-admin/exams/reports?groupBy=${groupBy}`);
  return parseJson<{ groupBy: string; rows: ExamReportRow[] }>(res);
}

export type PendingEvaluation = {
  _id: string;
  examId: string;
  examTitle: string;
  studentName: string;
  className?: string;
  answers: Record<string, unknown>;
  manualMarks: Record<string, number>;
  questions: Array<{ _id: string; questionText?: string; marks: number }>;
};

export async function fetchPendingEvaluations(): Promise<PendingEvaluation[]> {
  const res = await apiFetch('/api/super-admin/exams/pending-evaluation');
  return parseJson<PendingEvaluation[]>(res);
}

export async function gradeDescriptiveAnswers(resultId: string, scores: Record<string, number>) {
  const res = await apiFetch(`/api/super-admin/exams/results/${resultId}/grade`, {
    method: 'POST',
    body: JSON.stringify({ scores }),
  });
  return parseJson(res);
}

export async function uploadExamPaper(examId: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const base = resolveLargeUploadApiBaseUrl() || API_BASE_URL;
  const res = await fetch(`${base}/api/super-admin/exams/${examId}/paper`, {
    method: 'POST',
    headers: authHeaders(false),
    body: form,
  });
  const data = await parseJson<{ paperUrl?: string }>(res);
  return data.paperUrl || '';
}

export async function submitExamResult(input: SubmitExamInput): Promise<SubmitExamResponse> {
  const res = await apiFetch('/api/student/exam-results', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return parseJson<SubmitExamResponse>(res);
}

export async function fetchExamReview(examId: string, resultId?: string): Promise<{
  result: ExamResult;
  exam: Exam | null;
  questions: ExamQuestion[];
}> {
  const qs = resultId ? `?resultId=${encodeURIComponent(resultId)}` : '';
  const res = await apiFetch(`/api/student/exam-results/${examId}/review${qs}`);
  return parseJson(res);
}

export async function fetchStudentRankings(): Promise<ExamRanking[]> {
  const res = await apiFetch('/api/student/rankings');
  return parseJson<ExamRanking[]>(res);
}

export async function fetchExamRanking(examId: string): Promise<ExamRanking> {
  const res = await apiFetch(`/api/student/exams/${examId}/ranking`);
  return parseJson<ExamRanking>(res);
}

export type ExamAdvancedAnalytics = {
  difficultyTimeIntelligence?: unknown[];
  questionTypeMatrix?: unknown[];
  conceptVsApplication?: Array<{
    type: string;
    accuracy: number;
    correct: number;
    wrong: number;
    notAnswered: number;
  }>;
  chapterWeakness?: Array<{
    chapter: string;
    subject: string;
    accuracy: number;
    correct: number;
    wrong: number;
    total: number;
  }>;
  aiObservations?: string[];
  timeEfficiency?: {
    avgTimePerSubject?: Array<{ subject: string; avgTime: number; accuracy: number }>;
    slowestSubject: string;
    fastestSubject: string;
    timeWastedOnWrongQuestions: number;
    efficiencyScore: number;
    totalTimeTaken: number;
  };
  visuals?: {
    outcomePie?: { name: string; value: number }[];
    subjectPerformanceBars?: Array<{ subject: string; accuracy: number; avgTime: number }>;
  };
  recommendation?: {
    riskLevel?: string;
    focusAreas?: string[];
    strategy?: string;
    confidenceTrend?: string;
    actionPlan?: {
      today?: string[];
      thisWeek?: string[];
      beforeNextExam?: string[];
    };
  } | null;
};

export async function fetchExamAdvancedAnalytics(examId: string): Promise<ExamAdvancedAnalytics> {
  const res = await apiFetch(`/api/student/exam/${examId}/advanced-analytics`);
  return parseJson<ExamAdvancedAnalytics>(res);
}
