import { extractPdfText } from './aiStudio/bookTextExtraction.js';
import { imagesForExamQuestions } from './examPdfImages.js';

const SUBJECT_WORDS = {
  maths: 'maths',
  math: 'maths',
  mathematics: 'maths',
  physics: 'physics',
  chemistry: 'chemistry',
  biology: 'biology',
};

function cleanLine(line) {
  return String(line || '').replace(/\s+/g, ' ').trim();
}

function subjectFromHeading(line) {
  const word = cleanLine(line).toLowerCase().replace(/[^a-z\s]/g, '').trim();
  return SUBJECT_WORDS[word] || '';
}

function splitOptionLine(line) {
  const text = cleanLine(line);
  if (!text) return [];
  const re = /(?:^|\s)(?:\(([a-dA-D])\)|([a-dA-D])[\.\)])\s+/g;
  const hits = [...text.matchAll(re)];
  if (hits.length === 0) return [{ kind: 'text', text }];
  const parts = [];
  if (hits[0].index > 0) {
    const lead = text.slice(0, hits[0].index).trim();
    if (lead) parts.push({ kind: 'text', text: lead });
  }
  hits.forEach((hit, index) => {
    const start = hit.index + hit[0].length;
    const end = index + 1 < hits.length ? hits[index + 1].index : text.length;
    const body = text.slice(start, end).trim();
    const letter = String(hit[1] || hit[2] || '').toLowerCase();
    if (body && letter) parts.push({ kind: 'option', letter, text: body });
  });
  return parts;
}

function isQuestionStart(line) {
  return /^(?:q(?:uestion)?\s*)?\d{1,3}\s*[\.\)\:]\s+\S/i.test(line);
}

function questionBody(line) {
  return line.replace(/^(?:q(?:uestion)?\s*)?\d{1,3}\s*[\.\)\:]\s+/i, '').trim();
}

function questionNumber(line) {
  const match = line.match(/^(?:q(?:uestion)?\s*)?(\d{1,3})\s*[\.\)\:]/i);
  return match ? Number(match[1]) : 0;
}

function isAnswerLine(line) {
  return /^(?:answer|ans|correct(?:\s*answer)?)\s*[:\-]\s*\S/i.test(line);
}

function answerValue(line) {
  return line.replace(/^(?:answer|ans|correct(?:\s*answer)?)\s*[:\-]\s*/i, '').trim();
}

function isAnswerKeyHeading(line) {
  return /^(?:answer\s*key|answers|answer\s*sheet)\b/i.test(line);
}

function marksFromText(text) {
  const match = String(text || '').match(/[\[\(]\s*(\d+(?:\.\d+)?)\s*marks?\s*[\]\)]/i);
  return match ? Number(match[1]) : 1;
}

function stripMarks(text) {
  return String(text || '').replace(/\s*[\[\(]\s*\d+(?:\.\d+)?\s*marks?\s*[\]\)]/gi, '').trim();
}

function parseAnswerKeyLine(line) {
  const pairs = [];
  const re = /(\d{1,3})\s*[\.\)\-:]\s*\(?([a-dA-D]|-?\d+(?:\.\d+)?)\)?/g;
  let match;
  while ((match = re.exec(line))) {
    pairs.push({ number: Number(match[1]), answer: match[2] });
  }
  return pairs;
}

function letterToOption(letter, options) {
  const index = String(letter || '').toLowerCase().charCodeAt(0) - 97;
  if (index < 0 || index >= options.length) return '';
  return options[index]?.text || '';
}

/**
 * Read a text PDF and pull MCQ / integer questions. No external API.
 * Answer can sit on the question (`Answer: B`) or in a trailing answer key.
 */
export function parseExamQuestionsFromText(rawText, fallbackSubject = 'maths') {
  const lines = String(rawText || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(cleanLine)
    .filter(Boolean);

  const questions = [];
  const key = new Map();
  let current = null;
  let subject = SUBJECT_WORDS[String(fallbackSubject || '').trim().toLowerCase()] || String(fallbackSubject || 'maths').trim().toLowerCase() || 'maths';
  let inKey = false;

  const flush = () => {
    if (!current) return;
    current.questionText = stripMarks(current.lines.join(' '));
    current.marks = marksFromText(current.rawMarks) || 1;
    if (current.questionText) questions.push(current);
    current = null;
  };

  for (const line of lines) {
    if (isAnswerKeyHeading(line)) {
      flush();
      inKey = true;
      const rest = line.replace(/^(?:answer\s*key|answers|answer\s*sheet)\s*[:\-]?/i, '').trim();
      if (rest) {
        parseAnswerKeyLine(rest).forEach((pair) => key.set(pair.number, pair.answer));
      }
      continue;
    }

    if (inKey) {
      parseAnswerKeyLine(line).forEach((pair) => key.set(pair.number, pair.answer));
      continue;
    }

    const headingSubject = subjectFromHeading(line);
    if (headingSubject && !isQuestionStart(line)) {
      subject = headingSubject;
      continue;
    }

    if (isQuestionStart(line)) {
      flush();
      current = {
        number: questionNumber(line),
        lines: [questionBody(line)],
        options: [],
        answer: '',
        subject,
        rawMarks: line,
      };
      continue;
    }

    if (!current) continue;

    if (isAnswerLine(line)) {
      current.answer = answerValue(line);
      current.rawMarks += ` ${line}`;
      continue;
    }

    const pieces = splitOptionLine(line);
    let consumed = false;
    for (const piece of pieces) {
      if (piece.kind === 'option') {
        current.options.push({ letter: piece.letter, text: piece.text });
        consumed = true;
      }
    }
    if (!consumed) {
      current.lines.push(line);
      current.rawMarks += ` ${line}`;
    }
  }
  flush();

  return questions
    .map((question) => {
      const answerToken = String(question.answer || key.get(question.number) || '').trim();
      const optionTexts = question.options.map((option) => option.text).filter(Boolean);
      const letters = answerToken
        .split(/[,;]/)
        .map((part) => part.trim())
        .filter(Boolean);

      if (optionTexts.length >= 2) {
        const correctTexts = letters
          .map((part) => {
            if (/^[a-d]$/i.test(part)) return letterToOption(part, question.options);
            const hit = question.options.find((option) => option.text.toLowerCase() === part.toLowerCase());
            return hit?.text || '';
          })
          .filter(Boolean);
        if (!correctTexts.length) return null;
        const unique = [...new Set(correctTexts)];
        return {
          number: question.number,
          questionText: question.questionText,
          questionType: unique.length > 1 ? 'multiple' : 'mcq',
          subject: question.subject || 'maths',
          marks: question.marks,
          options: optionTexts.map((text) => ({
            text,
            isCorrect: unique.some((correct) => correct.toLowerCase() === text.toLowerCase()),
          })),
          correctAnswer: unique.length > 1 ? unique : unique[0],
        };
      }

      if (/^-?\d+(?:\.\d+)?$/.test(answerToken)) {
        return {
          number: question.number,
          questionText: question.questionText,
          questionType: 'integer',
          subject: question.subject || 'maths',
          marks: question.marks,
          options: [],
          correctAnswer: answerToken,
        };
      }
      return null;
    })
    .filter(Boolean);
}

export async function extractExamQuestionsFromPdf(buffer, fallbackSubject = 'maths', publicBase = '') {
  const extracted = await extractPdfText(buffer);
  const text = String(extracted.text || '').trim();
  if (text.length < 40) {
    const error = new Error(
      'This PDF has no selectable text. Upload a text PDF, or add the questions manually.',
    );
    error.status = 422;
    throw error;
  }
  const questions = parseExamQuestionsFromText(text, fallbackSubject);
  if (!questions.length) {
    const error = new Error(
      'No questions with answers were found in this PDF. Use numbered questions, options A–D, and an answer such as "Answer: B" or an answer key.',
    );
    error.status = 422;
    throw error;
  }
  try {
    const images = await imagesForExamQuestions(buffer, publicBase);
    for (const question of questions) {
      const urls = images.get(question.number) || [];
      question.questionImages = urls;
      question.questionImage = urls[0] || '';
    }
  } catch (error) {
    console.warn('Exam PDF images were not copied:', error?.message || error);
  }
  return questions;
}
