export const QA_QUESTION_TYPES = [
  'mcq',
  'true_false',
  'fill_blank',
  'match_following',
  'short_answer',
  'long_answer',
  'explain',
  'case_based',
  'assertion_reason',
  'sequence',
] as const;

export type QaQuestionType = (typeof QA_QUESTION_TYPES)[number];

export const QA_LEGACY_TYPE_ALIASES: Record<string, QaQuestionType> = {
  explain_own_words: 'explain',
};

export const QA_TYPE_LABELS: Record<QaQuestionType | 'explain_own_words', string> = {
  mcq: 'Multiple Choice',
  true_false: 'True / False',
  fill_blank: 'Fill in the Blank',
  match_following: 'Match the Following',
  short_answer: 'Short Answer',
  long_answer: 'Long Answer',
  explain: 'Explain in Own Words',
  explain_own_words: 'Explain in Own Words',
  case_based: 'Case Study',
  assertion_reason: 'Assertion & Reason',
  sequence: 'Arrange in Order',
};

export const QA_DIFFICULTY_COLORS = {
  easy: { bg: '#d1fae5', text: '#065f46', border: '#a7f3d0' },
  medium: { bg: '#fef3c7', text: '#92400e', border: '#fde68a' },
  hard: { bg: '#ffe4e6', text: '#9f1239', border: '#fecdd3' },
} as const;

export type SmartQaPair = { left?: string; right?: string };
export type SmartQaItem = { id?: string; text?: string };
export type SmartQaBlank = { answer?: string } | string;

export type SmartQaQuestion = {
  id?: string;
  type?: QaQuestionType | 'explain_own_words' | string;
  question?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | string;
  explanation?: string;
  correctAnswer?: string | string[];
  options?: string[];
  blanks?: SmartQaBlank[];
  pairs?: SmartQaPair[];
  caseText?: string;
  assertion?: string;
  reason?: string;
  items?: SmartQaItem[];
  correctOrder?: string[];
  rubricPoints?: string[];
};

export type SmartQaContent = {
  title?: string;
  questions?: SmartQaQuestion[];
};

export function normalizeQaType(type?: string): string {
  const t = String(type || '').trim();
  return QA_LEGACY_TYPE_ALIASES[t] || t;
}

export function qaTypeLabel(type?: string): string {
  const key = normalizeQaType(type) as QaQuestionType;
  return QA_TYPE_LABELS[key] || QA_TYPE_LABELS[type as keyof typeof QA_TYPE_LABELS] || type || 'Question';
}

export function formatCorrectAnswer(answer?: string | string[]): string {
  if (Array.isArray(answer)) return answer.join(' · ');
  return String(answer || '');
}
