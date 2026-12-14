import { apiFetch, unwrapApiData } from '@/src/lib/api';
import { getToken } from '@/src/lib/api';

export type ExamType = 'weekend' | 'mains' | 'advanced' | 'practice';
export type QuestionType = 'mcq' | 'multiple' | 'integer' | 'fill_blank' | 'descriptive';
export type ExamSubject = string;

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

export type ExamQuestion = {
  _id: string;
  questionText?: string;
  questionImage?: string | null;
  questionImages?: string[];
  questionType: QuestionType;
  options?: Array<{ text: string; image?: string; isCorrect?: boolean }>;
  correctAnswer?: unknown;
  marks: number;
  subject?: string;
  /** From the Question model; used by the result review breakdown. */
  chapter?: string;
  difficulty?: string;
  explanation?: string;
};

export type Exam = {
  _id: string;
  title: string;
  description?: string;
  examType: ExamType;
  productCode?: string;
  assignedClasses?: string[];
  classNumber?: string;
  subjects?: ExamSubject[];
  subject?: string;
  maxAttempts: number;
  duration: number;
  totalQuestions: number;
  totalMarks: number;
  startDate: string;
  endDate: string;
  paperUrl?: string;
  board: string;
  instructions?: string;
  isSchoolSpecific?: boolean;
  audienceMode?: 'all' | 'state' | 'zone' | 'schools';
  targetStates?: string[];
  targetZones?: string[];
  targetSchools?: Array<string | { _id: string }>;
  questions?: ExamQuestion[];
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
  answers?: Record<string, unknown>;
  subjectWiseScore?: Record<string, { correct: number; total: number; marks: number }>;
  questionAnalytics?: Array<{
    questionId?: string;
    index?: number;
    subject?: string;
    chapter?: string;
    difficulty?: string;
    status?: 'correct' | 'wrong' | 'not_answered';
    timeTaken?: number;
  }>;
};

export type ExamRanking = {
  examId: string;
  examTitle: string;
  rank: number;
  totalStudents: number;
  percentile: number;
  percentage: number;
  obtainedMarks: number;
  totalMarks: number;
  completedAt: string;
  resultId?: string;
};

async function uploadForm(path: string, form: FormData): Promise<unknown> {
  const token = await getToken();
  const { API_BASE_URL } = await import('@/src/lib/api');
  const url = `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { message?: string }).message || `Upload failed (${res.status})`);
  }
  return unwrapApiData(json) ?? json;
}

export async function fetchStudentExams(): Promise<Exam[]> {
  const res = await apiFetch('/api/student/exams');
  const data = unwrapApiData<Exam[]>(res.data) ?? res.data;
  return Array.isArray(data) ? data : [];
}

export async function fetchStudentExam(examId: string): Promise<Exam | null> {
  const res = await apiFetch(`/api/student/exams/${examId}`);
  return unwrapApiData<Exam>(res.data);
}

export async function fetchStudentExamResults(): Promise<ExamResult[]> {
  const res = await apiFetch('/api/student/exam-results');
  const data = unwrapApiData<ExamResult[]>(res.data) ?? res.data;
  return Array.isArray(data) ? data : [];
}

export async function fetchExamDraft(examId: string): Promise<{
  answers: Record<string, string | string[]>;
  startedAt: string;
  remainingSeconds: number;
} | null> {
  const res = await apiFetch(`/api/student/exam-drafts/${examId}`);
  if (!res.ok) return null;
  return unwrapApiData(res.data) ?? null;
}

export async function saveExamDraft(input: {
  examId: string;
  answers: Record<string, string | string[] | number>;
}): Promise<void> {
  await apiFetch(`/api/student/exam-drafts/${input.examId}`, {
    method: 'PUT',
    body: JSON.stringify({ answers: input.answers }),
  });
}

export async function fetchExamPerformanceReport(groupBy: 'student' | 'class' | 'school' | 'programme') {
  const res = await apiFetch(`/api/super-admin/exams/reports?groupBy=${groupBy}`);
  if (!res.ok) throw new Error(res.message || 'Report failed');
  return unwrapApiData<{ rows: Array<{ key: string; label: string; attempts: number; students: number; averagePercentage: number; pendingManual: number }> }>(res.data);
}

export async function submitExamResult(input: {
  examId: string;
  examTitle: string;
  timeTaken: number;
  answers: Record<string, string | string[] | number>;
}): Promise<ExamResult & { questions?: ExamQuestion[] }> {
  const res = await apiFetch('/api/student/exam-results', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(res.message || 'Submit failed');
  invalidateStudentExamsCache();
  return (unwrapApiData(res.data) ?? res.data) as ExamResult & { questions?: ExamQuestion[] };
}

export async function fetchExamReview(examId: string, resultId?: string) {
  const qs = resultId ? `?resultId=${encodeURIComponent(resultId)}` : '';
  const res = await apiFetch(`/api/student/exam-results/${examId}/review${qs}`);
  if (!res.ok) throw new Error(res.message || 'Review unavailable');
  return unwrapApiData<{
    result: ExamResult;
    questions: ExamQuestion[];
  }>(res.data);
}

export async function fetchStudentRankings(): Promise<ExamRanking[]> {
  const res = await apiFetch('/api/student/rankings');
  const data = unwrapApiData<ExamRanking[]>(res.data) ?? res.data;
  return Array.isArray(data) ? data : [];
}

export type StudentExamsBootstrap = {
  exams: Exam[];
  results: ExamResult[];
  rankings: ExamRanking[];
};

const EXAM_BOOTSTRAP_TTL_MS = 90_000;
let examBootstrapMem: { at: number; data: StudentExamsBootstrap } | null = null;
let examBootstrapInflight: Promise<StudentExamsBootstrap> | null = null;

export function getCachedStudentExamsBootstrap(): StudentExamsBootstrap | undefined {
  if (!examBootstrapMem) return undefined;
  if (Date.now() - examBootstrapMem.at > EXAM_BOOTSTRAP_TTL_MS) return undefined;
  return examBootstrapMem.data;
}

export function invalidateStudentExamsCache(): void {
  examBootstrapMem = null;
  examBootstrapInflight = null;
}

export async function fetchStudentExamsBootstrap(opts?: {
  refresh?: boolean;
}): Promise<StudentExamsBootstrap> {
  if (!opts?.refresh) {
    const cached = getCachedStudentExamsBootstrap();
    if (cached) return cached;
    if (examBootstrapInflight) return examBootstrapInflight;
  }

  const run = async (): Promise<StudentExamsBootstrap> => {
    const [exams, results, rankings] = await Promise.all([
      fetchStudentExams(),
      fetchStudentExamResults(),
      fetchStudentRankings(),
    ]);
    const data = { exams, results, rankings };
    examBootstrapMem = { at: Date.now(), data };
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    examBootstrapInflight = null;
  });
  examBootstrapInflight = promise;
  return promise;
}

export async function fetchExamRanking(examId: string): Promise<ExamRanking> {
  const res = await apiFetch(`/api/student/exams/${examId}/ranking`);
  if (!res.ok) throw new Error(res.message || 'Ranking unavailable');
  return unwrapApiData<ExamRanking>(res.data) as ExamRanking;
}

export async function fetchSuperAdminExams(): Promise<Exam[]> {
  const res = await apiFetch('/api/super-admin/exams');
  const data = unwrapApiData<Exam[]>(res.data) ?? res.data;
  return Array.isArray(data) ? data : [];
}

export async function fetchSuperAdminExam(examId: string): Promise<Exam | null> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`);
  if (!res.ok) return null;
  return unwrapApiData<Exam>(res.data);
}

export async function createExam(payload: Record<string, unknown>): Promise<Exam> {
  const res = await apiFetch('/api/super-admin/exams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Create failed');
  return unwrapApiData<Exam>(res.data) as Exam;
}

export async function updateExam(examId: string, payload: Record<string, unknown>): Promise<Exam> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Update failed');
  return unwrapApiData<Exam>(res.data) as Exam;
}

export async function deleteExam(examId: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(res.message || 'Delete failed');
}

export async function fetchExamQuestions(examId: string): Promise<ExamQuestion[]> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions`);
  const data = unwrapApiData<ExamQuestion[]>(res.data) ?? res.data;
  return Array.isArray(data) ? data : [];
}

export async function addExamQuestion(
  examId: string,
  payload: Record<string, unknown>,
): Promise<ExamQuestion> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Add question failed');
  return unwrapApiData<ExamQuestion>(res.data) as ExamQuestion;
}

export async function deleteExamQuestion(examId: string, questionId: string): Promise<void> {
  const res = await apiFetch(`/api/super-admin/exams/${examId}/questions/${questionId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(res.message || 'Delete question failed');
}

export type BulkUploadResult = {
  created?: number;
  count?: number;
  skippedSubjects?: number;
  errors?: string[];
  message?: string;
};

export async function bulkUploadExamQuestions(
  examId: string,
  file: { uri: string; name: string; mimeType: string },
  opts?: { importSubjects?: string[] },
): Promise<BulkUploadResult> {
  if (!opts?.importSubjects?.length) {
    throw new Error('Select at least one subject to import from the CSV.');
  }
  const { uploadMultipartFile } = await import('@/src/lib/upload-csv-native');
  const extraFields = { importSubjects: opts.importSubjects.join(',') };
  const res = await uploadMultipartFile(
    `/api/super-admin/exams/${encodeURIComponent(examId)}/questions/bulk-upload`,
    file,
    extraFields,
  );
  if (!res.ok) throw new Error(res.message || 'Bulk upload failed');
  const payload = (res.data ?? {}) as {
    created?: number;
    data?: unknown[];
    skippedSubjects?: number;
    errors?: string[];
    message?: string;
  };
  const created =
    payload.created ?? (Array.isArray(payload.data) ? payload.data.length : undefined);
  return {
    created,
    count: created,
    skippedSubjects: payload.skippedSubjects,
    errors: payload.errors,
    message: payload.message,
  };
}

export { uploadForm as uploadExamFormFile };

export async function fetchExamAdvancedAnalytics(examId: string): Promise<ExamAdvancedAnalytics> {
  const res = await apiFetch(`/api/student/exam/${examId}/advanced-analytics`);
  if (!res.ok) throw new Error(res.message || 'Analysis unavailable');
  return unwrapApiData<ExamAdvancedAnalytics>(res.data) as ExamAdvancedAnalytics;
}

export type ExamAdvancedAnalytics = {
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
    slowestSubject: string;
    fastestSubject: string;
    timeWastedOnWrongQuestions: number;
    totalTimeTaken: number;
  };
  visuals?: {
    subjectPerformanceBars?: Array<{ subject: string; accuracy: number; avgTime: number }>;
    outcomePie?: Array<{ name: string; value: number }>;
  };
  difficultyTimeIntelligence?: Array<{
    difficulty: string;
    totalQuestions: number;
    correctAnswered?: { count: number };
    wrongAnswered?: { count: number };
  }>;
  recommendation?: {
    riskLevel?: string;
    focusAreas?: string[];
    strategy?: string;
    actionPlan?: {
      today?: string[];
      thisWeek?: string[];
      beforeNextExam?: string[];
    };
  } | null;
};

export function examWindowStatus(exam: Exam): 'available' | 'upcoming' | 'expired' {
  const now = Date.now();
  const start = new Date(exam.startDate).getTime();
  const end = new Date(exam.endDate).getTime();
  if (now < start) return 'upcoming';
  if (now > end) return 'expired';
  return 'available';
}
