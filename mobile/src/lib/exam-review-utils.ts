import type { ExamQuestion, ExamResult } from '@/src/lib/exam-api';

export type QuestionReviewStatus = 'correct' | 'wrong' | 'not_answered';

export type QuestionReviewMeta = {
  status: QuestionReviewStatus;
  timeTaken?: number;
  subject?: string;
  chapter?: string;
  difficulty?: string;
};

export function extractAnswerText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object' && v !== null && 'text' in v) return String((v as { text: string }).text);
  return String(v);
}

export function formatUserAnswer(v: unknown): string {
  if (Array.isArray(v)) return v.map(extractAnswerText).filter(Boolean).join(', ') || '—';
  const text = extractAnswerText(v);
  return text || '—';
}

export function formatCorrectAnswer(q: ExamQuestion): string {
  if (q.questionType === 'multiple' && Array.isArray(q.correctAnswer)) {
    return q.correctAnswer.map(extractAnswerText).join(', ');
  }
  return extractAnswerText(q.correctAnswer) || '—';
}

export function isAnswerSelected(text: string, userAns: unknown): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  if (Array.isArray(userAns)) {
    return userAns.some((a) => extractAnswerText(a).trim().toLowerCase() === normalized);
  }
  return extractAnswerText(userAns).trim().toLowerCase() === normalized;
}

export function getQuestionReviewMeta(
  result: ExamResult,
  questions: ExamQuestion[],
  index: number,
): QuestionReviewMeta {
  const q = questions[index];
  const qId = String(q?._id || '');
  const analytics = result.questionAnalytics || [];
  const row = analytics.find((a) => a.questionId === qId || a.index === index);

  if (row?.status) {
    return {
      status: row.status,
      timeTaken: row.timeTaken,
      subject: row.subject || q?.subject,
      chapter: row.chapter || q?.chapter,
      difficulty: row.difficulty || q?.difficulty,
    };
  }

  const userAns = (result.answers as Record<string, unknown> | undefined)?.[qId];
  const userText = formatUserAnswer(userAns);
  if (userText === '—') {
    return {
      status: 'not_answered',
      subject: q?.subject,
      chapter: q?.chapter,
      difficulty: q?.difficulty,
    };
  }

  const correctText = formatCorrectAnswer(q);
  const status: QuestionReviewStatus =
    userText.trim().toLowerCase() === correctText.trim().toLowerCase() ? 'correct' : 'wrong';

  return {
    status,
    subject: q?.subject,
    chapter: q?.chapter,
    difficulty: q?.difficulty,
  };
}

export function buildQuestionReviewList(result: ExamResult, questions: ExamQuestion[]) {
  return questions.map((q, index) => ({
    index,
    questionId: String(q._id),
    meta: getQuestionReviewMeta(result, questions, index),
  }));
}

export function formatReviewDuration(sec?: number) {
  if (!sec || sec <= 0) return null;
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

const SUBJECT_LABEL: Record<string, string> = {
  maths: 'Maths',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
};

export function labelReviewSubject(s?: string) {
  if (!s) return '';
  return SUBJECT_LABEL[s.toLowerCase()] || s;
}
