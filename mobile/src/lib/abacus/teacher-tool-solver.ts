import type { RodState } from '@/src/components/abacus/InteractiveSoroban';
import { getSorobanNumeric } from '@/src/components/abacus/InteractiveSoroban';

export const TEACHER_ROD_COUNT = 13;

export type TeacherSolveStep = {
  rod: number;
  type: 'add' | 'sub' | 'info' | 'set';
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

/** Evaluate with decimals, brackets, and ×÷ before +− (BODMAS). */
export function calculateTeacherExpression(raw: string): number | null {
  const text = normalizeTeacherInput(raw);
  if (!text || !/^[\d+\-*/().]+$/.test(text)) return null;

  let pos = 0;
  const peek = () => text[pos];
  const consume = () => text[pos++];

  const parseNumber = (): number | null => {
    const start = pos;
    while (peek() >= '0' && peek() <= '9') pos++;
    if (peek() === '.') {
      pos++;
      while (peek() >= '0' && peek() <= '9') pos++;
    }
    if (pos === start) return null;
    const num = parseFloat(text.slice(start, pos));
    return Number.isNaN(num) ? null : num;
  };

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left == null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      if (right == null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left == null) return null;
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (right == null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    if (peek() === '+') {
      consume();
      return parseFactor();
    }
    if (peek() === '-') {
      consume();
      const value = parseFactor();
      return value == null ? null : -value;
    }
    if (peek() === '(') {
      consume();
      const value = parseExpression();
      if (value == null || peek() !== ')') return null;
      consume();
      return value;
    }
    return parseNumber();
  };

  const result = parseExpression();
  if (result == null || pos !== text.length) return null;
  if (Number.isInteger(result)) return result;
  // Abacus demos use at most 3 fractional rods — keep answers within that.
  return parseFloat(result.toFixed(3));
}

/**
 * Abacus tutorial answer label. Whole-number division with a remainder
 * shows quotient and remainder, e.g. 128÷7 → "18 ( 2 )".
 */
export function formatTeacherAnswerDisplay(
  raw: string,
  numeric: number | null = calculateTeacherExpression(raw),
): string {
  if (numeric == null) return '0';

  const q = parseQuestion(raw);
  const normalized = normalizeTeacherInput(raw);
  // Step-engine style chains only (no decimals / brackets).
  if (q && !/[().]/.test(normalized)) {
    let value = parseInt(q.start, 10);
    let remLabel: string | null = null;

    for (const opObj of q.operations) {
      const n = parseInt(opObj.num, 10);
      if (Number.isNaN(value) || Number.isNaN(n)) {
        remLabel = null;
        break;
      }
      if (opObj.op === '+') {
        value += n;
        remLabel = null;
      } else if (opObj.op === '-') {
        value -= n;
        remLabel = null;
      } else if (opObj.op === '*') {
        value *= n;
        remLabel = null;
      } else if (opObj.op === '/') {
        if (n === 0) {
          remLabel = null;
          break;
        }
        const remainder = value % n;
        const quotient = Math.floor(value / n);
        remLabel = remainder !== 0 ? `${quotient} ( ${remainder} )` : null;
        value = quotient;
      }
    }

    if (remLabel) return remLabel;
  }

  if (Number.isInteger(numeric)) return String(numeric);
  // Strip float noise / trailing zeros; cap at 3 dp (soroban fractional rods).
  const cleaned = parseFloat(numeric.toFixed(3));
  if (Number.isInteger(cleaned)) return String(cleaned);
  return String(cleaned);
}

/**
 * Why a simple decimal ×÷ cannot get bead steps (null = steps are available, or
 * the expression is not a single decimal ×÷).
 */
export function decimalMulDivStepsBlockReason(raw: string): string | null {
  const normalized = normalizeTeacherInput(raw);
  if (!normalized?.includes('.')) return null;
  if (/[()]/.test(normalized)) return null;
  const m = normalized.match(/^(\d+\.?\d*|\.\d+)([*/])(\d+\.?\d*|\.\d+)$/);
  if (!m) return null;

  const leftLabel = m[1];
  const op = m[2] as '*' | '/';
  const rightLabel = m[3];
  const da = countDecimalPlaces(leftLabel);
  const db = countDecimalPlaces(rightLabel);
  if (da > 3 || db > 3) {
    return 'Use at most 3 digits after the decimal for step-by-step.';
  }
  if (da === 0 && db === 0) return null;

  if (parseDecimalMulDivForSteps(raw)) return null;

  if (op === '/') {
    return (
      `${leftLabel} ÷ ${rightLabel} is not exact within 3 decimal places, ` +
      'so only the answer is shown. Try an exact example like 12.6÷2.1 or 25.2÷2.1.'
    );
  }
  return (
    `${leftLabel} × ${rightLabel} cannot be shown step-by-step on the abacus ` +
    '(product needs more than 3 decimal places).'
  );
}

/**
 * Place an answer label on the soroban so the kit matches the Answer box.
 * Ones always sits on a unit-marker rod (every 3rd from the right).
 */
export function rodsFromAnswerDisplay(answerLabel: string): {
  rods: RodState[];
  decimalPlaces: number;
} {
  const raw = String(answerLabel || '').trim();
  // Whole-number division with remainder: "18 ( 2 )" → show quotient on the board.
  const rem = raw.match(/^(\d+)\s*\(\s*\d+\s*\)$/);
  const token = rem ? rem[1] : raw;
  if (!/^\d+(\.\d+)?$/.test(token)) {
    return { rods: emptyTeacherRods(), decimalPlaces: 0 };
  }
  const places = countDecimalPlaces(token);
  const scaled = scaleToInt(token, places);
  if (scaled == null) {
    return { rods: emptyTeacherRods(), decimalPlaces: 0 };
  }
  // Pad fractional rods so ones lands on a unit-dot rod (e.g. 2 dp → 3 rods).
  const aligned = alignDecimalPlacesToUnitDot(places);
  const padded = scaled * 10 ** (aligned - places);
  return {
    rods: loadNumberOnRods(String(padded), emptyTeacherRods()),
    decimalPlaces: aligned,
  };
}

function parseQuestion(text: string) {
  const normalized = normalizeTeacherInput(text);
  // Step engine: whole-number chains only (decimals/brackets handled separately).
  const tokens = normalized.match(/(\d+|[+\-*/])/g);
  if (!tokens?.length) return null;

  const start = tokens.shift()!;
  const operations: Array<{ op: string; num: string }> = [];
  while (tokens.length >= 2) {
    operations.push({ op: tokens.shift()!, num: tokens.shift()! });
  }
  // Leftover token means malformed (e.g. trailing operator).
  if (tokens.length) return null;
  return { start, operations };
}

type ParsedTeacherQuestion = NonNullable<ReturnType<typeof parseQuestion>>;

function evalLeftToRight(parsed: ParsedTeacherQuestion): number | null {
  let value = parseInt(parsed.start, 10);
  if (Number.isNaN(value)) return null;
  for (const opObj of parsed.operations) {
    const n = parseInt(opObj.num, 10);
    if (Number.isNaN(n)) return null;
    if (opObj.op === '+') value += n;
    else if (opObj.op === '-') value -= n;
    else if (opObj.op === '*') value *= n;
    else if (opObj.op === '/') {
      if (n === 0) return null;
      value = Math.floor(value / n);
    } else return null;
  }
  return value;
}

/**
 * Turn simple bracket expressions into a left-to-right step chain when that
 * chain matches BODMAS (e.g. (21+3)÷4 → 21 + 3 ÷ 4).
 * Returns null when brackets are too complex for bead steps.
 */
export function flattenBracketsForSteps(raw: string): ParsedTeacherQuestion | null {
  const normalized = normalizeTeacherInput(raw);
  if (!normalized || !/[()]/.test(normalized)) return null;
  if (!/^[\d+\-*/()]+$/.test(normalized)) return null;

  let expr = normalized;
  let guard = 0;
  while (expr.includes('(') && guard++ < 20) {
    const next = expr.replace(/\(([^()]+)\)/g, '$1');
    if (next === expr) return null; // unbalanced
    expr = next;
  }
  if (/[()]/.test(expr)) return null;

  const parsed = parseQuestion(expr);
  if (!parsed) return null;

  const ltr = evalLeftToRight(parsed);
  const bodmas = calculateTeacherExpression(raw);
  if (ltr == null || bodmas == null || Number(bodmas) !== ltr) return null;
  return parsed;
}

function countDecimalPlaces(num: string): number {
  const dot = num.indexOf('.');
  if (dot < 0) return 0;
  return num.length - dot - 1;
}

function scaleToInt(num: string, places: number): number | null {
  const v = Math.round(parseFloat(num) * 10 ** places);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/**
 * Pad fractional rods so the ones place lands on a unit-marker rod
 * (every 3rd rod from the right on a 13-rod soroban).
 */
export function alignDecimalPlacesToUnitDot(dp: number): number {
  if (dp <= 0) return 0;
  return Math.ceil(dp / 3) * 3;
}

/**
 * Decimal +/− chains (e.g. 2.8+3.4) → scaled integer bead steps with a fixed
 * fractional rod count. Returns null for ×÷ or unsupported forms.
 */
export function parseDecimalAddSubForSteps(raw: string): {
  start: string;
  operations: Array<{ op: '+' | '-'; num: string }>;
  decimalPlaces: number;
} | null {
  const normalized = normalizeTeacherInput(raw);
  if (!normalized?.includes('.')) return null;
  // ×÷ handled by parseDecimalMulDivForSteps.
  if (/[*\/()]/.test(normalized)) return null;
  if (!/^(\d+\.?\d*|\.\d+)([+\-](\d+\.?\d*|\.\d+))*$/.test(normalized)) return null;

  const parts = normalized.split(/([+\-])/).filter(Boolean);
  if (!parts.length || parts.length % 2 === 0) return null;

  const nums: string[] = [];
  const ops: Array<'+' | '-'> = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) nums.push(parts[i]);
    else {
      if (parts[i] !== '+' && parts[i] !== '-') return null;
      ops.push(parts[i] as '+' | '-');
    }
  }
  if (nums.length !== ops.length + 1) return null;

  let significantPlaces = 0;
  for (const n of nums) {
    significantPlaces = Math.max(significantPlaces, countDecimalPlaces(n));
  }
  if (significantPlaces <= 0 || significantPlaces > 3) return null;

  // Ones sits on a unit-marker rod (e.g. 2 dp → 3 fractional rods).
  const decimalPlaces = alignDecimalPlacesToUnitDot(significantPlaces);
  const factor = 10 ** decimalPlaces;
  const scale = (n: string) => {
    const v = scaleToInt(n, decimalPlaces);
    return v == null ? null : String(v);
  };

  const start = scale(nums[0]);
  if (start == null) return null;
  const operations: Array<{ op: '+' | '-'; num: string }> = [];
  for (let i = 0; i < ops.length; i++) {
    const scaled = scale(nums[i + 1]);
    if (scaled == null) return null;
    operations.push({ op: ops[i], num: scaled });
  }

  // Sanity: scaled LTR should match calculator (within float noise).
  let scaledValue = parseInt(start, 10);
  for (const opObj of operations) {
    const n = parseInt(opObj.num, 10);
    scaledValue = opObj.op === '+' ? scaledValue + n : scaledValue - n;
  }
  const expected = calculateTeacherExpression(raw);
  if (expected == null || Math.round(expected * factor) !== scaledValue) return null;

  return { start, operations, decimalPlaces };
}

/**
 * Single decimal × or ÷ (e.g. 12.4×5, 23.4÷3) → scaled integer bead demo.
 * Multi-op / bracket forms stay answer-only.
 *
 * `decimalPlaces` is unit-dot aligned (1→3, 2→3) so ones sits on a marker rod.
 * `significantPlaces` is the true fractional length; `rodShift` pads empty
 * fractional rods on the right without changing the ×÷ digit math.
 */
export function parseDecimalMulDivForSteps(raw: string): {
  left: string;
  right: string;
  op: '*' | '/';
  decimalPlaces: number;
  significantPlaces: number;
  rodShift: number;
  leftLabel: string;
  rightLabel: string;
} | null {
  const normalized = normalizeTeacherInput(raw);
  if (!normalized?.includes('.')) return null;
  if (/[()]/.test(normalized)) return null;
  const m = normalized.match(/^(\d+\.?\d*|\.\d+)([*/])(\d+\.?\d*|\.\d+)$/);
  if (!m) return null;

  const leftLabel = m[1];
  const op = m[2] as '*' | '/';
  const rightLabel = m[3];
  const da = countDecimalPlaces(leftLabel);
  const db = countDecimalPlaces(rightLabel);
  if (da > 3 || db > 3) return null;
  if (da === 0 && db === 0) return null;

  const ia = scaleToInt(leftLabel, da);
  const ib = scaleToInt(rightLabel, db);
  if (ia == null || ib == null) return null;
  if (op === '/' && ib === 0) return null;

  let left: number;
  let right: number;
  let actualPlaces: number;
  if (op === '*') {
    left = ia;
    right = ib;
    actualPlaces = da + db;
  } else {
    // Clear operand decimals, then pad the dividend until the quotient is exact
    // (e.g. 5.5÷2 → 2.75 needs 2 dp, not just da−db = 1).
    left = ia * 10 ** Math.max(0, db - da);
    right = ib;
    actualPlaces = Math.max(0, da - db);
    while (left % right !== 0 && actualPlaces < 3) {
      left *= 10;
      actualPlaces += 1;
    }
  }

  if (actualPlaces > 3) return null;

  const expected = calculateTeacherExpression(raw);
  if (expected == null) return null;

  if (op === '*') {
    const scaledProduct = left * right;
    if (Math.round(expected * 10 ** actualPlaces) !== scaledProduct) return null;
  } else {
    if (left % right !== 0) return null; // still not exact within 3 dp
    const scaledQuotient = left / right;
    if (Math.round(expected * 10 ** actualPlaces) !== scaledQuotient) return null;
  }

  const decimalPlaces = alignDecimalPlacesToUnitDot(actualPlaces);
  const rodShift = decimalPlaces - actualPlaces;

  return {
    left: String(left),
    right: String(right),
    op,
    decimalPlaces,
    significantPlaces: actualPlaces,
    rodShift,
    leftLabel,
    rightLabel,
  };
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

function getPlaceName(index: number, decimalPlaces = 0): string {
  const fromRight = TEACHER_ROD_COUNT - 1 - index;
  if (decimalPlaces > 0) {
    const fromPoint = fromRight - decimalPlaces;
    if (fromPoint === -1) return 'Tenths';
    if (fromPoint === -2) return 'Hundredths';
    if (fromPoint === -3) return 'Thousandths';
    if (fromPoint < 0) return `10^${fromPoint}`;
    if (fromPoint === 0) return 'Ones';
    if (fromPoint === 1) return 'Tens';
    if (fromPoint === 2) return 'Hundreds';
    if (fromPoint === 3) return 'Thousands';
    return `10^${fromPoint}`;
  }
  if (fromRight === 0) return 'Ones';
  if (fromRight === 1) return 'Tens';
  if (fromRight === 2) return 'Hundreds';
  if (fromRight === 3) return 'Thousands';
  return `10^${fromRight}`;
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

function generateLoadSteps(
  num: string,
  tempStates: number[],
  steps: TeacherSolveStep[],
  decimalPlaces = 0,
  rodShift = 0,
) {
  const digits = num.split('');
  const max = digits.length;
  for (let i = max - 1; i >= 0; i--) {
    const rodIndex = TEACHER_ROD_COUNT - 1 - i - rodShift;
    if (rodIndex < 0) continue;
    const value = parseInt(digits[max - 1 - i], 10);
    tempStates[rodIndex] = value;
    steps.push({
      rod: rodIndex,
      type: 'set',
      value,
      tech: 'Load Number',
      text: `${getPlaceName(rodIndex, decimalPlaces)} : set ${value}`,
    });
  }
}

/** Carry must cascade — a single +1 into a 9 must roll into the next rod (mul/div demos). */
function carryLeft(tempStates: number[], fromRod: number) {
  let left = fromRod;
  while (left >= 0) {
    tempStates[left] = (tempStates[left] ?? 0) + 1;
    if (tempStates[left] <= 9) return;
    tempStates[left] = 0;
    left--;
  }
}

function generateStepsForPair(
  temp: { b: string; op: string },
  tempStates: number[],
  steps: TeacherSolveStep[],
  shift = 0,
  decimalPlaces = 0,
) {
  if (temp.op !== '+' && temp.op !== '-') return;

  const B = temp.b.split('');
  const max = B.length;

  for (let i = max - 1; i >= 0; i--) {
    const rodIndex = TEACHER_ROD_COUNT - 1 - i - shift;
    if (rodIndex < 0) continue;
    const d2 = parseInt(B[max - 1 - i], 10);
    const current = tempStates[rodIndex];
    const tech = detectTechnique(current, d2, temp.op);
    const result = temp.op === '+' ? current + d2 : current - d2;

    if (result > 9) {
      tempStates[rodIndex] = result - 10;
      carryLeft(tempStates, rodIndex - 1);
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
      text: `${getPlaceName(rodIndex, decimalPlaces)} : ${current} ${temp.op} ${d2}\nTechnique : ${tech}`,
    });
  }
}

/** Place label for power-of-10 from the right (0 = ones / rightmost fractional). */
function placeLabel(power: number, decimalPlaces = 0): string {
  return getPlaceName(TEACHER_ROD_COUNT - 1 - power, decimalPlaces).toLowerCase();
}

/** Digit × digit explanation: "2 × 7 = 14. Add 1 in thousands place and 4 in hundreds place". */
function formatMulDigitStep(
  digit: number,
  factor: number,
  placePower: number,
  decimalPlaces = 0,
): string {
  const product = digit * factor;
  if (product < 10) {
    return `${digit} × ${factor} = ${product} in ${placeLabel(placePower, decimalPlaces)} place`;
  }
  const ones = product % 10;
  const carry = Math.floor(product / 10);
  return `${digit} × ${factor} = ${product}. Add ${carry} in ${placeLabel(placePower + 1, decimalPlaces)} place and ${ones} in ${placeLabel(placePower, decimalPlaces)} place`;
}

function generateMultiplicationSteps(
  multiplicand: string,
  multiplier: string,
  tempStates: number[],
  steps: TeacherSolveStep[],
  decimalPlaces = 0,
  rodShift = 0,
) {
  const originalMc = parseInt(multiplicand, 10);
  const originalMl = parseInt(multiplier, 10);
  if (Number.isNaN(originalMc) || Number.isNaN(originalMl) || originalMc < 0 || originalMl < 0) {
    return;
  }

  if (originalMl === 0 || originalMc === 0) {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Multiplication',
      text: `${originalMc} × ${originalMl} = 0`,
    });
    tempStates.fill(0);
    return;
  }

  // Digit-by-digit: each multiplicand digit × each multiplier digit, placed by value.
  tempStates.fill(0);

  const mcDigits = String(originalMc)
    .split('')
    .map((d) => parseInt(d, 10));
  const mlDigits = String(originalMl)
    .split('')
    .map((d) => parseInt(d, 10));

  for (let mi = 0; mi < mlDigits.length; mi++) {
    const mlDigit = mlDigits[mi];
    if (mlDigit === 0) continue;
    const mlPlace = mlDigits.length - 1 - mi;

    for (let ci = 0; ci < mcDigits.length; ci++) {
      const mcDigit = mcDigits[ci];
      if (mcDigit === 0) continue;
      const mcPlace = mcDigits.length - 1 - ci;
      const resultPlace = mcPlace + mlPlace;
      const boardPlace = resultPlace + rodShift;
      const product = mcDigit * mlDigit;

      steps.push({
        rod: -1,
        type: 'info',
        value: 0,
        tech: 'Multiplication',
        text: formatMulDigitStep(mcDigit, mlDigit, boardPlace, decimalPlaces),
      });
      generateStepsForPair(
        { b: String(product), op: '+' },
        tempStates,
        steps,
        boardPlace,
        decimalPlaces,
      );
    }
  }
}

/** Format a scaled integer with a fixed fractional length (e.g. 620, 1 → "62.0"). */
export function formatScaledDecimal(scaled: number | string, places: number): string {
  const digits = String(Math.abs(Math.trunc(Number(scaled)) || 0));
  if (places <= 0) return digits.replace(/^0+(?=\d)/, '') || '0';
  const padded = digits.padStart(places + 1, '0');
  const split = padded.length - places;
  const whole = padded.slice(0, split).replace(/^0+(?=\d)/, '') || '0';
  const frac = padded.slice(split);
  return `${whole}.${frac}`;
}

function generateDivisionSteps(
  dividend: string,
  divisor: string,
  tempStates: number[],
  steps: TeacherSolveStep[],
  decimalPlaces = 0,
  labels?: { leftLabel: string; rightLabel: string },
  rodShift = 0,
  significantPlaces = decimalPlaces,
): string | null {
  const dv = parseInt(dividend, 10);
  const ds = parseInt(divisor, 10);
  if (Number.isNaN(dv) || Number.isNaN(ds)) return 'Division requires whole numbers';
  if (ds === 0) return 'Cannot divide by zero';
  if (dv < 0 || ds < 0) return 'Use positive whole numbers for the division demo';

  const remainder = dv % ds;
  const quotient = Math.floor(dv / ds);
  const leftShown = labels?.leftLabel ?? String(dv);
  const rightShown = labels?.rightLabel ?? String(ds);
  const workingHint =
    significantPlaces > 0 || labels
      ? ` (place value working: ${dv} ÷ ${ds})`
      : '';

  steps.push({
    rod: -1,
    type: 'info',
    value: 0,
    tech: 'Division',
    text: `Divide ${leftShown} ÷ ${rightShown}${workingHint}: one quotient digit at a time`,
  });
  generateLoadSteps(String(dv), tempStates, steps, decimalPlaces, rodShift);

  // Standard long-division technique: walk the dividend's digits left to right,
  // finding one quotient digit per place and subtracting (digit × divisor) shifted
  // to that place — not subtracting the divisor over and over.
  const digits = String(dv).split('').map((d) => parseInt(d, 10));
  const n = digits.length;
  let runningRemainder = 0;
  const quotientDigits: number[] = [];

  for (let i = 0; i < n; i++) {
    const place = n - 1 - i;
    const boardPlace = place + rodShift;
    runningRemainder = runningRemainder * 10 + digits[i];
    const q = Math.floor(runningRemainder / ds);
    quotientDigits.push(q);
    if (q > 0) {
      steps.push({
        rod: -1,
        type: 'info',
        value: 0,
        tech: 'Division',
        text: `--- ${getPlaceName(TEACHER_ROD_COUNT - 1 - boardPlace, decimalPlaces)} : quotient digit ${q} (${q} × ${ds} = ${q * ds}), subtract shifted ---`,
      });
      generateStepsForPair(
        { b: String(q * ds), op: '-' },
        tempStates,
        steps,
        boardPlace,
        decimalPlaces,
      );
    }
    runningRemainder -= q * ds;
  }

  const quotientDigitsStr = quotientDigits.join('').replace(/^0+(?=\d)/, '') || '0';
  const quotientDisplay = formatScaledDecimal(quotientDigitsStr, significantPlaces);

  if (remainder === 0) {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Division',
      text: `Quotient = ${quotientDisplay} — placing result on the board`,
    });
    // Clear every rod before loading the quotient (load uses set, but clear first
    // so leftover beads from long-division never bleed into the result).
    for (let r = 0; r < TEACHER_ROD_COUNT; r++) {
      if (tempStates[r] !== 0) {
        tempStates[r] = 0;
        steps.push({
          rod: r,
          type: 'set',
          value: 0,
          tech: 'Clear',
          text: `${getPlaceName(r, decimalPlaces)} : clear`,
        });
      }
    }
    generateLoadSteps(quotientDigitsStr, tempStates, steps, decimalPlaces, rodShift);
  } else {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Division',
      text: `Quotient = ${formatScaledDecimal(quotient, significantPlaces)}, remainder ${remainder} (board shows the remainder)`,
    });
  }

  return null;
}

export function buildTeacherSteps(question: string): {
  steps: TeacherSolveStep[];
  answer: number | null;
  error?: string;
  warning?: string;
  /** Fractional rods used when the question includes decimals. */
  decimalPlaces?: number;
} {
  const normalized = normalizeTeacherInput(question);
  const answer = calculateTeacherExpression(question);

  const decimalChain = parseDecimalAddSubForSteps(question);
  if (decimalChain) {
    const steps: TeacherSolveStep[] = [];
    const tempStates = new Array(TEACHER_ROD_COUNT).fill(0);
    const dp = decimalChain.decimalPlaces;
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Decimals',
      text: `Decimal addition — ${dp} place${dp === 1 ? '' : 's'} on the right`,
    });
    generateLoadSteps(decimalChain.start, tempStates, steps, dp);
    for (const opObj of decimalChain.operations) {
      generateStepsForPair({ b: opObj.num, op: opObj.op }, tempStates, steps, 0, dp);
    }
    return { steps, answer, decimalPlaces: dp };
  }

  const decimalMulDiv = parseDecimalMulDivForSteps(question);
  if (decimalMulDiv) {
    const steps: TeacherSolveStep[] = [];
    const tempStates = new Array(TEACHER_ROD_COUNT).fill(0);
    const dp = decimalMulDiv.decimalPlaces;
    const sig = decimalMulDiv.significantPlaces;
    const shift = decimalMulDiv.rodShift;
    const opSym = decimalMulDiv.op === '*' ? '×' : '÷';
    const placeNote =
      sig > 0 ? ` — ${sig} decimal place${sig === 1 ? '' : 's'}` : '';
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'Decimals',
      text: `Decimal ${decimalMulDiv.op === '*' ? 'multiplication' : 'division'}${placeNote} (${decimalMulDiv.leftLabel} ${opSym} ${decimalMulDiv.rightLabel})`,
    });
    if (decimalMulDiv.op === '*') {
      generateMultiplicationSteps(
        decimalMulDiv.left,
        decimalMulDiv.right,
        tempStates,
        steps,
        dp,
        shift,
      );
      const product = parseInt(decimalMulDiv.left, 10) * parseInt(decimalMulDiv.right, 10);
      steps.push({
        rod: -1,
        type: 'info',
        value: 0,
        tech: 'Multiplication',
        text: `Product = ${formatScaledDecimal(product, sig)}`,
      });
    } else {
      const divWarn = generateDivisionSteps(
        decimalMulDiv.left,
        decimalMulDiv.right,
        tempStates,
        steps,
        dp,
        { leftLabel: decimalMulDiv.leftLabel, rightLabel: decimalMulDiv.rightLabel },
        shift,
        sig,
      );
      if (divWarn) {
        return { steps: [], answer, error: divWarn, decimalPlaces: 0 };
      }
    }
    return { steps, answer, decimalPlaces: dp };
  }

  if (normalized.includes('.')) {
    return {
      steps: [],
      answer,
      error: 'This decimal expression cannot be shown step-by-step',
      decimalPlaces: 0,
    };
  }

  const flat = /[()]/.test(normalized) ? flattenBracketsForSteps(question) : null;
  const q = flat ?? (/[()]/.test(normalized) ? null : parseQuestion(question));
  if (!q) {
    return {
      steps: [],
      answer,
      error: /[()]/.test(normalized)
        ? 'This bracket expression cannot be shown step-by-step'
        : 'Invalid question - use numbers with + − × ÷',
    };
  }

  const steps: TeacherSolveStep[] = [];
  const tempStates = new Array(TEACHER_ROD_COUNT).fill(0);
  let runningValue = parseInt(q.start, 10);
  let warning: string | undefined;

  if (flat) {
    steps.push({
      rod: -1,
      type: 'info',
      value: 0,
      tech: 'BODMAS',
      text: `Brackets first — working left to right`,
    });
  }

  const needsInitialLoad =
    q.operations.length === 0 || (q.operations[0].op !== '*' && q.operations[0].op !== '/');
  if (needsInitialLoad) generateLoadSteps(q.start, tempStates, steps);

  for (const opObj of q.operations) {
    if (opObj.op === '+') {
      generateStepsForPair({ b: opObj.num, op: '+' }, tempStates, steps);
      runningValue += parseInt(opObj.num, 10);
    } else if (opObj.op === '-') {
      generateStepsForPair({ b: opObj.num, op: '-' }, tempStates, steps);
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

  return { steps, answer, warning, decimalPlaces: 0 };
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
      const opLabel =
        step.type === 'set' ? 'set' : step.type === 'add' ? '+' : '-';
      technique = `Technique : ${step.tech}\nStep : ${opLabel} ${step.value}`;
      rods = applyTeacherStep(rods, step);
    }
  }

  return { rods, stepLines, technique, highlightRod };
}

export function applyTeacherStep(rods: RodState[], step: TeacherSolveStep): RodState[] {
  if (step.type === 'info') return rods;
  if (step.type === 'set') return setRodDigit(rods, step.rod, step.value);

  let next = cloneRods(rods);
  const current = getRodDigit(next, step.rod);
  let result = step.type === 'add' ? current + step.value : current - step.value;

  if (result > 9) {
    next = setRodDigit(next, step.rod, result - 10);
    let left = step.rod - 1;
    while (left >= 0) {
      const carried = getRodDigit(next, left) + 1;
      if (carried <= 9) {
        next = setRodDigit(next, left, carried);
        break;
      }
      next = setRodDigit(next, left, 0);
      left--;
    }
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

export function formatBoardValue(rods: RodState[], decimalPlaces = 0): string {
  if (decimalPlaces <= 0) return String(getSorobanNumeric(rods));
  const raw = rods.map((r) => (r.heaven ? 5 : 0) + r.earth).join('');
  const padded = raw.padStart(decimalPlaces + 1, '0');
  const split = padded.length - decimalPlaces;
  const whole = padded.slice(0, split).replace(/^0+(?=\d)/, '') || '0';
  const frac = padded.slice(split).replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
}
