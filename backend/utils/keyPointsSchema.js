export const KEY_POINT_IMPORTANCE = ['high', 'medium', 'low'];

export const KEY_POINT_EXAM_FREQUENCY = ['frequently_asked', 'important', 'revision'];

export const KEY_POINT_DIFFICULTY = ['easy', 'medium', 'hard'];

export const KEY_POINT_FIELDS = [
  'pointNumber',
  'title',
  'description',
  'importance',
  'examFrequency',
  'difficulty',
  'rememberTip',
  'example',
  'relatedConcept',
];

function nonEmpty(value) {
  return value != null && String(value).trim() !== '';
}

function assertExactKeys(obj, allowed, label, issues) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    issues.push(`${label} must be an object`);
    return;
  }
  const keys = Object.keys(obj);
  for (const k of allowed) {
    if (!keys.includes(k)) issues.push(`${label} missing ${k}`);
  }
  for (const k of keys) {
    if (!allowed.includes(k)) issues.push(`${label} has unexpected key: ${k}`);
  }
}

export function validateKeyPointsPayload(data) {
  const issues = [];
  if (!data || typeof data !== 'object') {
    return { valid: false, issues: ['Root must be an object'] };
  }

  assertExactKeys(data, ['title', 'points'], 'Root', issues);
  if (!nonEmpty(data.title)) issues.push('Missing or empty title');

  if (!Array.isArray(data.points)) {
    issues.push('Missing points array');
    return { valid: false, issues };
  }
  if (!data.points.length) issues.push('points must contain at least 1 item');

  const seenNumbers = new Set();
  for (const [i, p] of data.points.entries()) {
    const label = `Point ${i + 1}`;
    if (!p || typeof p !== 'object') {
      issues.push(`${label} must be an object`);
      continue;
    }

    assertExactKeys(p, KEY_POINT_FIELDS, label, issues);

    const num = p.pointNumber;
    if (typeof num !== 'number' || !Number.isInteger(num) || num < 1) {
      issues.push(`${label} pointNumber must be a positive integer`);
    } else if (seenNumbers.has(num)) {
      issues.push(`${label} duplicate pointNumber: ${num}`);
    } else {
      seenNumbers.add(num);
    }

    if (!nonEmpty(p.title)) issues.push(`${label} missing title`);
    if (!nonEmpty(p.description)) issues.push(`${label} missing description`);
    if (!KEY_POINT_IMPORTANCE.includes(p.importance)) {
      issues.push(`${label} importance must be one of: ${KEY_POINT_IMPORTANCE.join(', ')}`);
    }
    if (!KEY_POINT_EXAM_FREQUENCY.includes(p.examFrequency)) {
      issues.push(`${label} examFrequency must be one of: ${KEY_POINT_EXAM_FREQUENCY.join(', ')}`);
    }
    if (!KEY_POINT_DIFFICULTY.includes(p.difficulty)) {
      issues.push(`${label} difficulty must be one of: ${KEY_POINT_DIFFICULTY.join(', ')}`);
    }
    if (!nonEmpty(p.rememberTip)) issues.push(`${label} missing rememberTip`);
    if (!nonEmpty(p.example)) issues.push(`${label} missing example`);
    if (!nonEmpty(p.relatedConcept)) issues.push(`${label} missing relatedConcept`);
  }

  return { valid: issues.length === 0, issues };
}
