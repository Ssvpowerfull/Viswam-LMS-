import { QA_DIFFICULTIES, QA_LEGACY_TYPE_ALIASES, QA_QUESTION_TYPES } from '../constants/aiContentStudio.js';

const BASE_KEYS = ['id', 'type', 'difficulty', 'explanation'];

/** Allowed keys per question type (no extras). */
export const QA_TYPE_ALLOWED_KEYS = {
  mcq: [...BASE_KEYS, 'question', 'options', 'correctAnswer'],
  true_false: [...BASE_KEYS, 'question', 'correctAnswer'],
  fill_blank: [...BASE_KEYS, 'question', 'correctAnswer', 'blanks'],
  match_following: [...BASE_KEYS, 'question', 'pairs', 'correctAnswer'],
  short_answer: [...BASE_KEYS, 'question', 'correctAnswer'],
  long_answer: [...BASE_KEYS, 'question', 'correctAnswer', 'rubricPoints'],
  explain: [...BASE_KEYS, 'question', 'correctAnswer', 'rubricPoints'],
  case_based: [...BASE_KEYS, 'question', 'caseText', 'correctAnswer', 'rubricPoints'],
  assertion_reason: [...BASE_KEYS, 'assertion', 'reason', 'correctAnswer', 'question'],
  sequence: [...BASE_KEYS, 'question', 'items', 'correctOrder', 'correctAnswer'],
};

export function normalizeQaQuestionType(type) {
  const t = String(type || '').trim();
  return QA_LEGACY_TYPE_ALIASES[t] || t;
}

function nonEmpty(value) {
  return value != null && String(value).trim() !== '';
}

function assertNoExtraKeys(obj, allowed, label, issues) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) issues.push(`${label} has unexpected key: ${k}`);
  }
}

export function validateSmartQaQuestion(q, index, seenIds) {
  const issues = [];
  const label = `Question ${index + 1}`;

  if (!q || typeof q !== 'object') {
    issues.push(`${label} must be an object`);
    return issues;
  }

  const type = normalizeQaQuestionType(q.type);
  if (!QA_QUESTION_TYPES.includes(type)) {
    issues.push(`${label} type must be one of: ${QA_QUESTION_TYPES.join(', ')}`);
    return issues;
  }

  const allowed = QA_TYPE_ALLOWED_KEYS[type];
  assertNoExtraKeys(q, allowed, label, issues);

  for (const k of BASE_KEYS) {
    if (!(k in q)) issues.push(`${label} missing ${k}`);
  }

  if (!nonEmpty(q.id)) {
    issues.push(`${label} missing id`);
  } else if (seenIds.has(q.id)) {
    issues.push(`Duplicate question id: ${q.id}`);
  } else {
    seenIds.add(q.id);
  }

  if (!QA_DIFFICULTIES.includes(q.difficulty)) {
    issues.push(`${label} difficulty must be one of: ${QA_DIFFICULTIES.join(', ')}`);
  }
  if (!nonEmpty(q.explanation)) issues.push(`${label} missing explanation`);

  function validateCorrectAnswer({ allowArray = false } = {}) {
    if (allowArray && Array.isArray(q.correctAnswer)) {
      if (!q.correctAnswer.length || !q.correctAnswer.every((a) => nonEmpty(a))) {
        issues.push(`${label} correctAnswer array must have non-empty items`);
      }
      return;
    }
    if (!nonEmpty(q.correctAnswer)) issues.push(`${label} missing correctAnswer`);
  }

  switch (type) {
    case 'mcq': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      if (!Array.isArray(q.options) || q.options.length < 2) {
        issues.push(`${label} mcq must have options array with at least 2 items`);
      } else if (!q.options.includes(q.correctAnswer)) {
        issues.push(`${label} correctAnswer must match one of the mcq options`);
      }
      break;
    }
    case 'true_false': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      validateCorrectAnswer();
      const ans = String(q.correctAnswer || '').trim().toLowerCase();
      if (ans && ans !== 'true' && ans !== 'false') {
        issues.push(`${label} true_false correctAnswer must be "True" or "False"`);
      }
      break;
    }
    case 'fill_blank': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      const hasBlankMarker = /_{2,}|\.{3,}|\[blank\]/i.test(String(q.question));
      if (!hasBlankMarker && !Array.isArray(q.blanks)) {
        issues.push(`${label} fill_blank question should include a blank (____) or provide blanks array`);
      }
      if (Array.isArray(q.blanks)) {
        if (!q.blanks.length) issues.push(`${label} blanks array must not be empty`);
        for (const [bi, b] of q.blanks.entries()) {
          if (!nonEmpty(b?.answer ?? b)) {
            issues.push(`${label} blanks[${bi}] missing answer`);
          }
        }
      }
      validateCorrectAnswer({ allowArray: true });
      break;
    }
    case 'match_following': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      if (!Array.isArray(q.pairs) || q.pairs.length < 2) {
        issues.push(`${label} match_following must have pairs array with at least 2 items`);
      } else {
        for (const [pi, pair] of q.pairs.entries()) {
          if (!pair || typeof pair !== 'object') {
            issues.push(`${label} pairs[${pi}] must be an object`);
            continue;
          }
          if (!nonEmpty(pair.left)) issues.push(`${label} pairs[${pi}] missing left`);
          if (!nonEmpty(pair.right)) issues.push(`${label} pairs[${pi}] missing right`);
        }
      }
      validateCorrectAnswer();
      break;
    }
    case 'short_answer':
    case 'long_answer':
    case 'explain': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      validateCorrectAnswer();
      if (Array.isArray(q.rubricPoints) && !q.rubricPoints.every((p) => nonEmpty(p))) {
        issues.push(`${label} rubricPoints must be non-empty strings`);
      }
      break;
    }
    case 'case_based': {
      if (!nonEmpty(q.caseText)) issues.push(`${label} missing caseText`);
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      validateCorrectAnswer();
      break;
    }
    case 'assertion_reason': {
      if (!nonEmpty(q.assertion)) issues.push(`${label} missing assertion`);
      if (!nonEmpty(q.reason)) issues.push(`${label} missing reason`);
      validateCorrectAnswer();
      break;
    }
    case 'sequence': {
      if (!nonEmpty(q.question)) issues.push(`${label} missing question`);
      if (!Array.isArray(q.items) || q.items.length < 2) {
        issues.push(`${label} sequence must have items array with at least 2 items`);
      } else {
        const ids = new Set();
        for (const [ii, item] of q.items.entries()) {
          if (!item || typeof item !== 'object') {
            issues.push(`${label} items[${ii}] must be an object`);
            continue;
          }
          if (!nonEmpty(item.id)) issues.push(`${label} items[${ii}] missing id`);
          else ids.add(item.id);
          if (!nonEmpty(item.text)) issues.push(`${label} items[${ii}] missing text`);
        }
        if (!Array.isArray(q.correctOrder) || q.correctOrder.length !== q.items.length) {
          issues.push(`${label} correctOrder must list every item id in the correct sequence`);
        } else {
          const orderSet = new Set(q.correctOrder);
          if (orderSet.size !== q.correctOrder.length) {
            issues.push(`${label} correctOrder must not contain duplicate ids`);
          }
          for (const id of q.correctOrder) {
            if (!ids.has(id)) issues.push(`${label} correctOrder contains unknown id: ${id}`);
          }
          for (const id of ids) {
            if (!orderSet.has(id)) issues.push(`${label} correctOrder missing id: ${id}`);
          }
        }
      }
      validateCorrectAnswer();
      break;
    }
    default:
      break;
  }

  return issues;
}

export function validateSmartQaPayload(data) {
  const issues = [];
  if (!data || typeof data !== 'object') {
    return { valid: false, issues: ['Root must be an object'] };
  }
  const rootKeys = Object.keys(data);
  for (const k of ['title', 'questions']) {
    if (!rootKeys.includes(k)) issues.push(`Root missing required key: ${k}`);
  }
  for (const k of rootKeys) {
    if (!['title', 'questions'].includes(k)) issues.push(`Root has unexpected key: ${k}`);
  }
  if (!nonEmpty(data.title)) issues.push('Missing or empty title');
  if (!Array.isArray(data.questions)) {
    issues.push('Missing questions array');
    return { valid: false, issues };
  }
  if (!data.questions.length) issues.push('questions must contain at least 1 item');

  const seenIds = new Set();
  for (const [i, q] of data.questions.entries()) {
    issues.push(...validateSmartQaQuestion(q, i, seenIds));
  }

  return { valid: issues.length === 0, issues };
}
