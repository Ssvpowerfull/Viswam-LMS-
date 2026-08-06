import type { AbacusQuestionItem, AbacusQuestionSet } from '@/src/lib/abacus/types';

/** Fix mojibake / legacy ops stored in older question sets. */
export function normalizeAbacusOp(op: string): string {
  const s = String(op ?? '').trim();
  if (!s) return s;
  if (s === 'Ã-' || s === 'Ãƒ-' || s === 'x' || s === 'X' || s === '*') return '×';
  if (s === 'Ã·' || s === 'Ãƒ·' || s === '/') return '÷';
  if (s === 'âˆš' || s === '√') return '√';
  return s;
}

function inferExpressionLine(q: AbacusQuestionItem): string | null {
  const ops = q.ops || [];
  const nums = q.numbers || [];

  if (ops.length === 1 && /%/.test(String(ops[0])) && nums.length >= 2) {
    return `${nums[0]}\u00A0% of ${nums[1]}`;
  }
  if (nums.length === 3 && ops.length === 2) {
    const op1 = normalizeAbacusOp(ops[0]);
    const op2 = normalizeAbacusOp(ops[1]);
    // Bracket sums (BODMAS) multiply/divide after the bracket - not column add/sub chains.
    if (op2 === '×' || op2 === '÷') {
      return `(${nums[0]} ${op1} ${nums[1]}) ${op2} ${nums[2]}`;
    }
  }
  if (nums.length === 1 && ops.length === 1 && /[√âˆš]/.test(String(ops[0]))) {
    return `√${nums[0]}`;
  }
  if (nums.length === 2 && ops.length === 1) {
    const op = normalizeAbacusOp(ops[0]);
    if (op === '×' || op === '÷') {
      return `${nums[0]} ${op} ${nums[1]}`;
    }
  }
  return null;
}

/** Single-line math expressions (not vertical column addition). */
export function isAbacusExpressionQuestion(q: AbacusQuestionItem): boolean {
  const type = String(q.type || '').toLowerCase();
  if (type === 'mastering' || type === 'standard') {
    return false;
  }
  if (
    ['sqrt', 'percent', 'bodmas', 'mul', 'divi', 'decimal', 'decimalmul', 'decimaldivi'].includes(type)
  ) {
    return true;
  }
  return inferExpressionLine(q) != null;
}

export function getAbacusQuestionLines(q: AbacusQuestionItem): string[] {
  const type = String(q.type || '').toLowerCase();
  if (type === 'sqrt') {
    return [`√${q.numbers[0]}`];
  }
  if (type === 'percent') {
    return [`${q.numbers[0]}\u00A0% of ${q.numbers[1]}`];
  }
  if (type === 'bodmas') {
    const op1 = normalizeAbacusOp(q.ops?.[0] ?? '+');
    const op2 = normalizeAbacusOp(q.ops?.[1] ?? '×');
    return [`(${q.numbers[0]} ${op1} ${q.numbers[1]}) ${op2} ${q.numbers[2]}`];
  }
  if (type === 'mul') {
    return [`${q.numbers[0]} × ${q.numbers[1]}`];
  }
  if (type === 'divi') {
    return [`${q.numbers[0]} ÷ ${q.numbers[1]}`];
  }
  if (type === 'decimal') {
    return [`${Number(q.numbers[0]).toFixed(1)} + ${Number(q.numbers[1]).toFixed(1)}`];
  }
  if (type === 'decimalmul') {
    return [`${Number(q.numbers[0]).toFixed(1)} × ${q.numbers[1]}`];
  }
  if (type === 'decimaldivi') {
    return [`${Number(q.numbers[0]).toFixed(1)} ÷ ${q.numbers[1]}`];
  }

  const inferred = inferExpressionLine(q);
  if (inferred) return [inferred];

  if (!q.numbers?.length) return ['?'];
  const lines: string[] = [String(q.numbers[0])];
  for (let i = 0; i < (q.ops?.length || 0); i++) {
    const op = normalizeAbacusOp(q.ops[i]);
    lines.push(`${op}${q.numbers[i + 1] ?? ''}`);
  }
  return lines;
}

export function formatAbacusQuestion(q: AbacusQuestionItem): string {
  const lines = getAbacusQuestionLines(q);
  if (lines.length === 1) return lines[0];
  return lines.join('\n');
}

export const DIGITAL_PRACTICE_LABEL = 'Digital Practice';
export const PHYSICAL_PRACTICE_LABEL = 'Physical Practice / Visualization';
export const ASSIGNMENT_LABEL = 'Assignment';
export const TEACHER_TOOL_LABEL = 'Tutorial';

export function formatPracticeMode(mode: string): string {
  if (mode === 'assessment') return ASSIGNMENT_LABEL;
  if (mode === 'physical-practice') return PHYSICAL_PRACTICE_LABEL;
  return DIGITAL_PRACTICE_LABEL;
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
  if (mode === 'assessment') return 'Abacus Assignment';
  if (mode === 'physical-practice') return PHYSICAL_PRACTICE_LABEL;
  return DIGITAL_PRACTICE_LABEL;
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

function seniorLevelNumber(levelName: string): number | null {
  const n = /^S(\d{1,2})$/i.exec(String(levelName || '').trim());
  return n ? Number(n[1]) : null;
}

/** Seniors S4+ - students type answers (physical kit or digital practice). */
export function requiresManualAnswerEntry(category: string, levelName: string): boolean {
  const cat = String(category || '').trim().toLowerCase();
  if (cat !== 'seniors') return false;
  const n = seniorLevelNumber(levelName);
  return n != null && n >= 4;
}

/** Seniors S6+ - decimal answers allowed in typed input. */
export function allowsDecimalAnswers(category: string, levelName: string): boolean {
  const cat = String(category || '').trim().toLowerCase();
  if (cat !== 'seniors') return false;
  const n = seniorLevelNumber(levelName);
  return n != null && n >= 6;
}

/** @deprecated Prefer requiresManualAnswerEntry */
export function requiresManualDecimalEntry(category: string, levelName: string): boolean {
  return requiresManualAnswerEntry(category, levelName);
}

/** Keep only digits and a single decimal point. */
export function sanitizeDecimalAnswerInput(raw: string): string {
  let out = '';
  let dotUsed = false;
  for (const ch of raw) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === '.' && !dotUsed) {
      out += ch;
      dotUsed = true;
    }
  }
  return out;
}

export function scoreAbacusAnswer(userValue: number, correct: number): boolean {
  if (Number.isNaN(userValue)) return false;
  if (Number.isInteger(correct) && Number.isInteger(userValue)) {
    return userValue === correct;
  }
  return Math.abs(userValue - correct) < 0.01;
}

/** Human-readable level label for results (e.g. S8 → Level 8). */
export function formatAbacusLevelLabel(category: string, levelName: string): string {
  const raw = String(levelName || '').trim();
  if (!raw || /^n\/?a$/i.test(raw) || raw === '-' || raw === '—' || /^level$/i.test(raw)) {
    return '';
  }

  // "Level 1 (...)" dropdown labels → "Level 1"
  const alreadyLabeled = /^level\s+(\d+)/i.exec(raw);
  if (alreadyLabeled) return `Level ${alreadyLabeled[1]}`;

  const starJunior = /^SJ(\d)$/i.exec(raw);
  if (starJunior) return `Level ${starJunior[1]}`;

  const junior = /^J(\d)$/i.exec(raw);
  if (junior) return `Level ${junior[1]}`;

  const senior = /^S(\d{1,2})$/i.exec(raw);
  if (senior) return `Level ${senior[1]}`;

  const cat = String(category || '').trim().toLowerCase();
  if (cat === 'volumes' && /^volume\s+/i.test(raw)) return raw;

  return raw;
}

/** Category + level line for result screens (e.g. "Category: Juniors · Level 1"). */
export function formatAbacusResultMeta(category: string, levelName: string): string {
  const cat = String(category || '').trim() || '-';
  const level = formatAbacusLevelLabel(category, levelName);
  if (!level) return `Category: ${cat}`;
  // level already includes "Level N" for catalog codes — don't prefix "Level:" again
  return `Category: ${cat} · ${level}`;
}

export type ActivePracticeSession = {
  set: AbacusQuestionSet;
  index: number;
  score: number;
  startedAt: number;
};
