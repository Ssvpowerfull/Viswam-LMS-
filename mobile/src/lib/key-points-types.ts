export const KEY_POINT_IMPORTANCE = ['high', 'medium', 'low'] as const;
export const KEY_POINT_EXAM_FREQUENCY = ['frequently_asked', 'important', 'revision'] as const;
export const KEY_POINT_DIFFICULTY = ['easy', 'medium', 'hard'] as const;

export type KeyPointImportance = (typeof KEY_POINT_IMPORTANCE)[number];
export type KeyPointExamFrequency = (typeof KEY_POINT_EXAM_FREQUENCY)[number];
export type KeyPointDifficulty = (typeof KEY_POINT_DIFFICULTY)[number];

export const IMPORTANCE_LABELS: Record<KeyPointImportance, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const EXAM_FREQUENCY_LABELS: Record<KeyPointExamFrequency, string> = {
  frequently_asked: 'Frequently Asked',
  important: 'Important',
  revision: 'Revision',
};

export const DIFFICULTY_LABELS: Record<KeyPointDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export const IMPORTANCE_COLORS: Record<KeyPointImportance, { bg: string; text: string; border: string }> = {
  high: { bg: '#ffe4e6', text: '#9f1239', border: '#fecdd3' },
  medium: { bg: '#fef3c7', text: '#92400e', border: '#fde68a' },
  low: { bg: '#f1f5f9', text: '#334155', border: '#e2e8f0' },
};

export const EXAM_FREQ_COLORS: Record<KeyPointExamFrequency, { bg: string; text: string; border: string }> = {
  frequently_asked: { bg: '#ede9fe', text: '#5b21b6', border: '#ddd6fe' },
  important: { bg: '#dbeafe', text: '#1e40af', border: '#bfdbfe' },
  revision: { bg: '#ccfbf1', text: '#115e59', border: '#99f6e4' },
};

export const DIFFICULTY_COLORS: Record<KeyPointDifficulty, { bg: string; text: string; border: string }> = {
  easy: { bg: '#d1fae5', text: '#065f46', border: '#a7f3d0' },
  medium: { bg: '#fef3c7', text: '#92400e', border: '#fde68a' },
  hard: { bg: '#ffe4e6', text: '#9f1239', border: '#fecdd3' },
};

export type KeyPoint = {
  pointNumber?: number;
  title?: string;
  description?: string;
  importance?: KeyPointImportance | string;
  examFrequency?: KeyPointExamFrequency | string;
  difficulty?: KeyPointDifficulty | string;
  rememberTip?: string;
  example?: string;
  relatedConcept?: string;
  id?: string;
  text?: string;
  whyItMatters?: string;
};

export type KeyPointsContent = {
  title?: string;
  points?: KeyPoint[];
};

export function isLegacyKeyPoint(p: KeyPoint): boolean {
  return Boolean(p.text) && !p.description && !p.title;
}

export function normalizeKeyPoint(p: KeyPoint, index: number): KeyPoint {
  if (!isLegacyKeyPoint(p)) return p;
  return {
    pointNumber: p.pointNumber ?? index + 1,
    title: `Key point ${index + 1}`,
    description: p.text || '',
    // HUI-099: legacy points were never rated — leave importance/frequency/difficulty and examples absent so
    // previews, filter counts and exports show nothing instead of invented "Medium / Important" ratings.
    rememberTip: p.whyItMatters || undefined,
  };
}

export function sortKeyPoints(points: KeyPoint[]): KeyPoint[] {
  return [...points].sort((a, b) => (a.pointNumber ?? 999) - (b.pointNumber ?? 999));
}

export function labelImportance(v?: string) {
  return IMPORTANCE_LABELS[v as KeyPointImportance] || v || '-';
}

export function labelExamFrequency(v?: string) {
  return EXAM_FREQUENCY_LABELS[v as KeyPointExamFrequency] || v || '-';
}

export function labelDifficulty(v?: string) {
  return DIFFICULTY_LABELS[v as KeyPointDifficulty] || v || '-';
}
