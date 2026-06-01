import type { AbacusQuestionItem, AbacusQuestionSet } from '@/src/lib/abacus/types';

export function getAbacusQuestionLines(q: AbacusQuestionItem): string[] {
  const type = q.type || '';
  if (type === 'mul') {
    return [`${q.numbers[0]} × ${q.numbers[1]}`];
  }
  if (type === 'divi') {
    return [`${q.numbers[0]} ÷ ${q.numbers[1]}`];
  }
  if (type === 'decimalmul') {
    return [`${Number(q.numbers[0]).toFixed(1)} × ${q.numbers[1]}`];
  }
  if (type === 'decimaldivi') {
    return [`${Number(q.numbers[0]).toFixed(1)} ÷ ${q.numbers[1]}`];
  }
  if (!q.numbers?.length) return ['?'];
  const lines: string[] = [String(q.numbers[0])];
  for (let i = 0; i < (q.ops?.length || 0); i++) {
    lines.push(`${q.ops[i]}${q.numbers[i + 1] ?? ''}`);
  }
  return lines;
}

export function formatAbacusQuestion(q: AbacusQuestionItem): string {
  if (!q.numbers?.length) return 'Question';
  const parts: string[] = [String(q.numbers[0])];
  for (let i = 0; i < (q.ops?.length || 0); i++) {
    parts.push(q.ops[i], String(q.numbers[i + 1] ?? ''));
  }
  return parts.join(' ');
}

export function formatPracticeMode(mode: string): string {
  if (mode === 'assessment') return 'Assessment';
  if (mode === 'physical-practice') return 'Physical Practice';
  return 'Digital Practice';
}

export function formatResultDate(value: string): string {
  try {
    return new Date(value).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

export function scorePercent(score: number, total: number): number {
  if (!total) return 0;
  return Math.round((score / total) * 100);
}

export type PracticeMode = 'practice' | 'physical-practice' | 'assessment';

export function practiceModeLabel(mode: PracticeMode): string {
  return formatPracticeMode(mode);
}

export function practiceIntroTitle(mode: PracticeMode): string {
  if (mode === 'assessment') return 'Abacus Assessment';
  if (mode === 'physical-practice') return 'Physical Abacus Practice';
  return 'Digital Abacus Practice';
}

export function practiceIntroSubtitle(mode: PracticeMode, category: string, level: string): string {
  if (mode === 'assessment') {
    return `Timed test · ${category} · ${level}`;
  }
  if (mode === 'physical-practice') {
    return `Use your real abacus · ${category} · ${level}`;
  }
  return `Interactive soroban · ${category} · ${level}`;
}

export function defaultQuestionCount(mode: PracticeMode): number {
  return mode === 'assessment' ? 20 : 25;
}

export function assessmentTimeLimitSec(mode: PracticeMode): number | null {
  return mode === 'assessment' ? 300 : null;
}

export type ActivePracticeSession = {
  set: AbacusQuestionSet;
  index: number;
  score: number;
  startedAt: number;
};
