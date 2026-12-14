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

export const IMPORTANCE_STYLES: Record<KeyPointImportance, string> = {
  high: 'bg-rose-100 text-rose-800 border-rose-200',
  medium: 'bg-amber-100 text-amber-900 border-amber-200',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const EXAM_FREQ_STYLES: Record<KeyPointExamFrequency, string> = {
  frequently_asked: 'bg-violet-100 text-violet-800 border-violet-200',
  important: 'bg-blue-100 text-blue-800 border-blue-200',
  revision: 'bg-teal-100 text-teal-800 border-teal-200',
};

export const DIFFICULTY_STYLES: Record<KeyPointDifficulty, string> = {
  easy: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  medium: 'bg-amber-100 text-amber-900 border-amber-200',
  hard: 'bg-rose-100 text-rose-800 border-rose-200',
};

/** New schema */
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
  /** @deprecated legacy */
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
  return [...points].sort((a, b) => {
    const an = a.pointNumber ?? 999;
    const bn = b.pointNumber ?? 999;
    return an - bn;
  });
}

export function labelImportance(v?: string) {
  return IMPORTANCE_LABELS[v as KeyPointImportance] || v || '—';
}

export function labelExamFrequency(v?: string) {
  return EXAM_FREQUENCY_LABELS[v as KeyPointExamFrequency] || v || '—';
}

export function labelDifficulty(v?: string) {
  return DIFFICULTY_LABELS[v as KeyPointDifficulty] || v || '—';
}
