/**
 * Grade OMR answers against assessment question key.
 * answers: Record<string, string[]> | Map
 *
 * Multi-correct: Super Admin may set 1–4 correctAnswers on one question (A–D).
 * Student gets marks only when their marked set matches exactly (same letters,
 * any order). Extra/missing bubbles = wrong. Empty = skipped.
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

export function questionSubjectLabel(question, assessment) {
  return (
    String(question?.subject || '').trim() ||
    String(assessment?.subject || '').trim() ||
    'Overall'
  );
}

export function subjectsForAssessment(assessment) {
  const questions = Array.isArray(assessment?.questions) ? assessment.questions : [];
  const fromQuestions = [
    ...new Set(questions.map((q) => questionSubjectLabel(q, assessment)).filter((s) => s && s !== 'Overall')),
  ];
  if (fromQuestions.length) return fromQuestions;
  const paper = String(assessment?.subject || '').trim();
  if (paper) return [paper];
  return ['Overall'];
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
  const subjectMarks = {};

  const bucketFor = (label) => {
    if (!subjectMarks[label]) {
      subjectMarks[label] = { obtained: 0, total: 0, correct: 0, wrong: 0, skipped: 0 };
    }
    return subjectMarks[label];
  };

  for (const q of questions) {
    const num = Number(q.number);
    const given = getAnswer(num);
    const correct = normalizeOmrAnswerList(q.correctAnswers);
    const qMarks = Number(q.marks) || 0;
    const bucket = bucketFor(questionSubjectLabel(q, assessment));
    bucket.total += qMarks;

    if (!given.length) {
      skippedCount += 1;
      bucket.skipped += 1;
      continue;
    }
    if (answersEqual(given, correct)) {
      correctCount += 1;
      bucket.correct += 1;
      marksObtained += qMarks;
      bucket.obtained += qMarks;
    } else {
      wrongCount += 1;
      bucket.wrong += 1;
      const penalty = Number(q.negativeMarks) || 0;
      marksObtained -= penalty;
      bucket.obtained -= penalty;
    }
  }

  if (marksObtained < 0) marksObtained = 0;
  for (const bucket of Object.values(subjectMarks)) {
    if (bucket.obtained < 0) bucket.obtained = 0;
    bucket.obtained = Math.round(bucket.obtained * 100) / 100;
  }
  const percentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 1000) / 10 : 0;

  return {
    marksObtained: Math.round(marksObtained * 100) / 100,
    totalMarks,
    correctCount,
    wrongCount,
    skippedCount,
    percentage,
    subjectMarks,
  };
}

export function parseAnswerKeyCsv(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const rows = [];
  let colMap = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (!parts.length) continue;

    if (i === 0 && /question/i.test(line) && /answer/i.test(line)) {
      const lower = parts.map((p) => p.toLowerCase());
      colMap = {
        subject: lower.findIndex((p) => /subject/.test(p)),
        number: lower.findIndex((p) => /question|q\.?\s*no|qnum|number/.test(p)),
        answer: lower.findIndex((p) => /answer|key|correct/.test(p)),
        marks: lower.findIndex((p) => /^marks?$|positive|pos/.test(p) && !/neg/.test(p)),
        negative: lower.findIndex((p) => /neg/.test(p)),
      };
      if (colMap.number < 0) colMap.number = 0;
      if (colMap.answer < 0) colMap.answer = 1;
      continue;
    }

    let number;
    let answerRaw;
    let marksRaw;
    let negRaw;
    let subject;

    if (colMap) {
      number = parseInt(parts[colMap.number], 10);
      answerRaw = parts[colMap.answer];
      marksRaw = colMap.marks >= 0 ? parts[colMap.marks] : undefined;
      negRaw = colMap.negative >= 0 ? parts[colMap.negative] : undefined;
      subject = colMap.subject >= 0 ? parts[colMap.subject] : undefined;
    } else if (/^[A-Za-z]/.test(parts[0]) && parts.length >= 3 && Number.isFinite(parseInt(parts[1], 10))) {
      // Subject,Question,Answer,Marks,Negative (no header)
      subject = parts[0];
      number = parseInt(parts[1], 10);
      answerRaw = parts[2];
      marksRaw = parts[3];
      negRaw = parts[4];
    } else {
      number = parseInt(parts[0], 10);
      answerRaw = parts[1];
      marksRaw = parts[2];
      negRaw = parts[3];
    }

    if (!Number.isFinite(number) || number < 1) continue;
    const correctAnswers = normalizeOmrAnswerList(answerRaw);
    if (!correctAnswers.length) continue;
    const marks = marksRaw != null && marksRaw !== '' ? Number(marksRaw) : 1;
    const negativeMarks = negRaw != null && negRaw !== '' ? Number(negRaw) : 0;
    rows.push({
      number,
      subject: subject ? String(subject).trim() : undefined,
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
    if (row) {
      out.push({
        number: row.number,
        subject: row.subject || undefined,
        correctAnswers: row.correctAnswers,
        marks: row.marks,
        negativeMarks: row.negativeMarks,
      });
    } else {
      out.push({ number: n, correctAnswers: ['A'], marks: 1, negativeMarks: 0 });
    }
  }
  return out;
}
