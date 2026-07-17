import type { RodState } from '@/src/components/abacus/InteractiveSoroban';
import { getSorobanNumeric } from '@/src/components/abacus/InteractiveSoroban';

export const TEACHER_ROD_COUNT = 13;

export type TeacherSolveStep = {
  rod: number;
  type: 'add' | 'sub' | 'info';
  value: number;
  tech: string;
  text: string;
};

function rodDigit(rod: RodState): number {
  return (rod.heaven ? 5 : 0) + rod.earth;
}

export function normalizeTeacherInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/plus/g, '+')
    .replace(/minus/g, '-')
    .replace(/times/g, '*')
    .replace(/dividedby/g, '/')
    .replace(/divided\s*by/g, '/')
    .replace(/div/g, '/')
    .replace(/[x×]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/\s+/g, '');
}

export function calculateTeacherExpression(raw: string): number | null {
  const text = normalizeTeacherInput(raw);
  const tokens = text.match(/(\d+(\.\d+)?|[+\-*/])/g);
  if (!tokens?.length) return null;

  let result = parseFloat(tokens.shift()!);
  while (tokens.length >= 2) {
    const op = tokens.shift()!;
    const num = parseFloat(tokens.shift()!);
    if (op === '+') result += num;
    else if (op === '-') result -= num;
    else if (op === '*') result *= num;
    else if (op === '/') {
      if (num === 0) return null;
      result /= num;
    }
  }
  if (Number.isInteger(result)) return result;
  return parseFloat(result.toFixed(4));
}

function parseQuestion(text: string) {
  const normalized = normalizeTeacherInput(text);
  const tokens = normalized.match(/(\d+|[+\-*/])/g);
  if (!tokens?.length) return null;

  const start = tokens.shift()!;
  const operations: Array<{ op: string; num: string }> = [];
  while (tokens.length >= 2) {
    operations.push({ op: tokens.shift()!, num: tokens.shift()! });
  }
  return { start, operations };
}

function detectTechnique(a: number, b: number, op: string): string {
  if (op === '+') {
    if (
      (b === 1 && a === 4) ||
      (b === 2 && [3, 4].includes(a)) ||
      (b === 3 && [2, 3, 4].includes(a)) ||
      (b === 4 && [1, 2, 3, 4].includes(a))
    ) {
      return "5's Complement";
    }
    if (
      (b === 6 && [5, 6, 7, 8].includes(a)) ||
      (b === 7 && [5, 6, 7].includes(a)) ||
      (b === 8 && [5, 6].includes(a)) ||
      (b === 9 && [5].includes(a))
    ) {
      return 'Mixed Complement';
    }
    if (
      (b === 1 && a === 9) ||
      (b === 2 && [8, 9].includes(a)) ||
      (b === 3 && [7, 8, 9].includes(a)) ||
      (b === 4 && [6, 7, 8, 9].includes(a)) ||
      (b === 5 && [5, 6, 7, 8, 9].includes(a)) ||
      (b === 6 && [4, 9].includes(a)) ||
      (b === 7 && [3, 4, 8, 9].includes(a)) ||
      (b === 8 && [2, 3, 4, 7, 8, 9].includes(a)) ||
      (b === 9 && [1, 2, 3, 4, 5, 6, 7, 8, 9].includes(a))
    ) {
      return "10's Complement";
    }
    return 'Direct Addition';
  }

  if (op === '-') {
    if (
      (b === 1 && a === 5) ||
      (b === 2 && [5, 6].includes(a)) ||
      (b === 3 && [5, 6, 7].includes(a)) ||
      (b === 4 && [5, 6, 7, 8].includes(a))
    ) {
      return "5's Complement";
    }
    if (
      (b === 6 && [1, 2, 3, 4].includes(a)) ||
      (b === 7 && [2, 3, 4].includes(a)) ||
      (b === 8 && [3, 4].includes(a)) ||
      (b === 9 && a === 4)
    ) {
      return 'Mixed Complement';
    }
    if (a < b) return "10's Complement";
    return 'Direct Subtraction';
  }

  return 'Direct';
}

function getPlaceName(index: number): string {
  const place = TEACHER_ROD_COUNT - 1 - index;
  if (place === 0) return 'Ones';
  if (place === 1) return 'Tens';
  if (place === 2) return 'Hundreds';
  if (place === 3) return 'Thousands';
  return `10^${place}`;
}

function cloneRods(rods: RodState[]): RodState[] {
  return rods.map((r) => ({ ...r }));
}

export function setRodDigit(rods: RodState[], index: number, val: number): RodState[] {
  const next = cloneRods(rods);
  if (index < 0 || index >= next.length) return next;
  const v = Math.max(0, Math.min(9, val));
  next[index] = v >= 5 ? { heaven: true, earth: v - 5 } : { heaven: false, earth: v };
  return next;
}

export function getRodDigit(rods: RodState[], index: number): number {
  if (index < 0 || index >= rods.length) return 0;
  return rodDigit(rods[index]);
}

export function emptyTeacherRods(): RodState[] {
  return Array.from({ length: TEACHER_ROD_COUNT }, () => ({ heaven: false, earth: 0 }));
}

export function loadNumberOnRods(num: string, rods: RodState[]): RodState[] {
  let next = cloneRods(rods);
  const digits = num.split('').reverse();
  for (let i = 0; i < digits.length; i++) {
    const rodIndex = TEACHER_ROD_COUNT - 1 - i;
    if (rodIndex < 0) continue;
    next = setRodDigit(next, rodIndex, parseInt(digits[i], 10));
  }
  return next;
}

function generateLoadSteps(num: string, tempStates: number[], steps: TeacherSolveStep[]) {
  const digits = num.split('');
  const max = digits.length;
  for (let i = max - 1; i >= 0; i--) {
    const rodIndex = TEACHER_ROD_COUNT - 1 - i;
    const value = parseInt(digits[max - 1 - i], 10);
    tempStates[rodIndex] = value;
    steps.push({
      rod: rodIndex,
      type: 'add',
      value,
      tech: 'Load Number',
      text: `${getPlaceName(rodIndex)} : set ${value}`,
    });
  }
}

function generateStepsForPair(
  temp: { a: string; b: string; op: string },
  tempStates: number[],
  steps: TeacherSolveStep[],
) {
  if (temp.op !== '+' && temp.op !== '-') return;

  const B = temp.b.split('');
  const max = B.length;

  for (let i = max - 1; i >= 0; i--) {
    const rodIndex = TEACHER_ROD_COUNT - 1 - i;
    const d2 = parseInt(B[max - 1 - i], 10);
    const current = tempStates[rodIndex];
    const tech = detectTechnique(current, d2, temp.op);
    const result = temp.op === '+' ? current + d2 : current - d2;

    if (result > 9) {
      tempStates[rodIndex] = result - 10;
      const left = rodIndex - 1;
      if (left >= 0) tempStates[left] += 1;
    } else if (result < 0) {
      let left = rodIndex - 1;
      while (left >= 0 && tempStates[left] === 0) {
        tempStates[left] = 9;
        left--;
      }
      if (left >= 0) tempStates[left] -= 1;
      tempStates[rodIndex] = result + 10;
    } else {
      tempStates[rodIndex] = result;
    }

    steps.push({
      rod: rodIndex,
      type: temp.op === '+' ? 'add' : 'sub',
      value: d2,
      tech,
      text: `${getPlaceName(rodIndex)} : ${current} ${temp.op} ${d2}\nTechnique : ${tech}`,
    });
  }
}

function generateMultiplicationSteps(
  multiplicand: string,
  multiplier: string,
  tempStates: number[],
  steps: TeacherSolveStep[],
) {
  const mc = parseInt(multiplicand, 10);
  const ml = parseInt(multiplier, 10);
  if (Number.isNaN(mc) || Number.isNaN(ml) || mc < 0 || ml < 0) return;

  if (ml === 0 || mc === 0) {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Multiplication',
      text: `${mc} × ${ml} = 0`,
    });
    tempStates.fill(0);
    return;
  }

  steps.push({
    rod: -1,
    type: 'info',
    value: 0,
    tech: 'Multiplication',
    text: `Multiply ${mc} × ${ml}: add ${mc}, ${ml} time(s)`,
  });
  tempStates.fill(0);

  for (let i = 0; i < ml; i++) {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Multiplication',
      text: `--- Addition ${i + 1} of ${ml}: + ${mc} ---`,
    });
    generateStepsForPair(
      {
        a: tempStates.slice().reverse().join('').replace(/^0+/, '') || '0',
        b: String(mc),
        op: '+',
      },
      tempStates,
      steps,
    );
  }
}

function generateDivisionSteps(
  dividend: string,
  divisor: string,
  tempStates: number[],
  steps: TeacherSolveStep[],
): string | null {
  const dv = parseInt(dividend, 10);
  const ds = parseInt(divisor, 10);
  if (Number.isNaN(dv) || Number.isNaN(ds)) return 'Division requires whole numbers';
  if (ds === 0) return 'Cannot divide by zero';
  if (dv < 0 || ds < 0) return 'Use positive whole numbers for the division demo';

  const remainder = dv % ds;
  steps.push({
    rod: -1,
    type: 'info',
    value: 0,
    tech: 'Division',
    text: `Divide ${dv} ÷ ${ds}: subtract ${ds} repeatedly`,
  });
  generateLoadSteps(String(dv), tempStates, steps);

  let running = dv;
  let count = 0;
  while (running >= ds) {
    count++;
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Division',
      text: `--- Subtraction ${count}: ${running} − ${ds} ---`,
    });
    generateStepsForPair({ a: String(running), b: String(ds), op: '-' }, tempStates, steps);
    running -= ds;
  }

  steps.push({
    rod: -1,
    type: 'info',
    value: 0,
    tech: 'Division',
    text:
      remainder === 0
        ? `Quotient = ${count} (board shows 0)`
        : `Quotient = ${count}, remainder ${remainder} (board shows ${running})`,
  });

  if (remainder !== 0) {
    return `${dv} ÷ ${ds} leaves remainder ${remainder}. Quotient is ${Math.floor(dv / ds)} R${remainder}.`;
  }
  return null;
}

export function buildTeacherSteps(question: string): {
  steps: TeacherSolveStep[];
  answer: number | null;
  error?: string;
  warning?: string;
} {
  const q = parseQuestion(question);
  if (!q) {
    return { steps: [], answer: null, error: 'Invalid question - use numbers with + − × ÷' };
  }

  const answer = calculateTeacherExpression(question);
  const steps: TeacherSolveStep[] = [];
  const tempStates = new Array(TEACHER_ROD_COUNT).fill(0);
  let runningValue = parseInt(q.start, 10);
  let warning: string | undefined;

  const needsInitialLoad =
    q.operations.length === 0 || (q.operations[0].op !== '*' && q.operations[0].op !== '/');
  if (needsInitialLoad) generateLoadSteps(q.start, tempStates, steps);

  for (const opObj of q.operations) {
    if (opObj.op === '+') {
      generateStepsForPair({ a: runningValue.toString(), b: opObj.num, op: '+' }, tempStates, steps);
      runningValue += parseInt(opObj.num, 10);
    } else if (opObj.op === '-') {
      generateStepsForPair({ a: runningValue.toString(), b: opObj.num, op: '-' }, tempStates, steps);
      runningValue -= parseInt(opObj.num, 10);
    } else if (opObj.op === '*') {
      generateMultiplicationSteps(runningValue.toString(), opObj.num, tempStates, steps);
      runningValue *= parseInt(opObj.num, 10);
    } else if (opObj.op === '/') {
      const divWarn = generateDivisionSteps(runningValue.toString(), opObj.num, tempStates, steps);
      if (divWarn) warning = divWarn;
      const divisor = parseInt(opObj.num, 10);
      runningValue = divisor === 0 ? runningValue : Math.floor(runningValue / divisor);
    }
  }

  return { steps, answer, warning };
}

export function replayTeacherSteps(
  steps: TeacherSolveStep[],
  upToExclusive: number,
): {
  rods: RodState[];
  stepLines: string[];
  technique: string;
  highlightRod: number | null;
} {
  let rods = emptyTeacherRods();
  const stepLines: string[] = [];
  let technique = 'Ready';
  let highlightRod: number | null = null;

  for (let i = 0; i < upToExclusive; i++) {
    const step = steps[i];
    stepLines.push(step.text);
    if (step.type === 'info') {
      technique = step.tech;
      highlightRod = null;
    } else {
      highlightRod = step.rod;
      technique = `Technique : ${step.tech}\nStep : ${step.type === 'add' ? '+' : '-'} ${step.value}`;
      rods = applyTeacherStep(rods, step);
    }
  }

  return { rods, stepLines, technique, highlightRod };
}

export function applyTeacherStep(rods: RodState[], step: TeacherSolveStep): RodState[] {
  if (step.type === 'info') return rods;

  let next = cloneRods(rods);
  const current = getRodDigit(next, step.rod);
  let result = step.type === 'add' ? current + step.value : current - step.value;

  if (result > 9) {
    next = setRodDigit(next, step.rod, result - 10);
    const left = Math.max(0, step.rod - 1);
    if (left >= 0) next = setRodDigit(next, left, getRodDigit(next, left) + 1);
  } else if (result < 0) {
    let left = Math.max(0, step.rod - 1);
    while (left >= 0 && getRodDigit(next, left) === 0) {
      next = setRodDigit(next, left, 9);
      left--;
    }
    if (left >= 0) next = setRodDigit(next, left, getRodDigit(next, left) - 1);
    next = setRodDigit(next, step.rod, result + 10);
  } else {
    next = setRodDigit(next, step.rod, result);
  }

  return next;
}

export function formatBoardValue(rods: RodState[]): string {
  return String(getSorobanNumeric(rods));
}
