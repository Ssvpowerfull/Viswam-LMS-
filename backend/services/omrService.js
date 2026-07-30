/**
 * Grade OMR answers against assessment question key.
 * answers: Record<string, string[]> | Map
 */
export function normalizeOmrChoice(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeOmrAnswerList(raw) {
  if (raw == null) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/[,|/]/);
  return [...new Set(list.map(normalizeOmrChoice).filter(Boolean))].sort();
}

function answersEqual(a, b) {
  const left = normalizeOmrAnswerList(a);
  const right = normalizeOmrAnswerList(b);
  if (left.length !== right.length) return false;
  return left.every((v, i) => v === right[i]);
}

export function gradeOmrAnswers(assessment, answersInput) {
  const questions = Array.isArray(assessment?.questions) ? assessment.questions : [];
  const totalMarks = Number(assessment?.totalMarks) || questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);

  const getAnswer = (num) => {
    if (!answersInput) return [];
    if (typeof answersInput.get === 'function') {
      return normalizeOmrAnswerList(answersInput.get(String(num)) ?? answersInput.get(num));
    }
    return normalizeOmrAnswerList(answersInput[String(num)] ?? answersInput[num]);
  };

  let marksObtained = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;

  for (const q of questions) {
    const num = Number(q.number);
    const given = getAnswer(num);
    const correct = normalizeOmrAnswerList(q.correctAnswers);
    if (!given.length) {
      skippedCount += 1;
      continue;
    }
    if (answersEqual(given, correct)) {
      correctCount += 1;
      marksObtained += Number(q.marks) || 0;
    } else {
      wrongCount += 1;
      marksObtained -= Number(q.negativeMarks) || 0;
    }
  }

  if (marksObtained < 0) marksObtained = 0;
  const percentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 1000) / 10 : 0;

  return {
    marksObtained: Math.round(marksObtained * 100) / 100,
    totalMarks,
    correctCount,
    wrongCount,
    skippedCount,
    percentage,
  };
}

export function parseAnswerKeyCsv(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /question/i.test(line) && /answer/i.test(line)) continue;
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (parts.length < 2) continue;
    const number = parseInt(parts[0], 10);
    if (!Number.isFinite(number) || number < 1) continue;
    const correctAnswers = normalizeOmrAnswerList(parts[1]);
    if (!correctAnswers.length) continue;
    const marks = parts[2] != null && parts[2] !== '' ? Number(parts[2]) : 1;
    const negativeMarks = parts[3] != null && parts[3] !== '' ? Number(parts[3]) : 0;
    rows.push({
      number,
      correctAnswers,
      marks: Number.isFinite(marks) ? marks : 1,
      negativeMarks: Number.isFinite(negativeMarks) ? Math.max(0, negativeMarks) : 0,
    });
  }
  return rows.sort((a, b) => a.number - b.number);
}

export function buildQuestionsFromKey(rows, totalQuestions) {
  const byNum = new Map(rows.map((r) => [r.number, r]));
  const count = Math.max(totalQuestions || 0, rows.length, ...rows.map((r) => r.number), 0);
  const out = [];
  for (let n = 1; n <= count; n++) {
    const row = byNum.get(n);
    if (row) out.push(row);
    else {
      out.push({ number: n, correctAnswers: ['A'], marks: 1, negativeMarks: 0 });
    }
  }
  return out;
}
