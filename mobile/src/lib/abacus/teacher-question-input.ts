/** Calculator keys allowed in teacher tutorial questions. */
export const TEACHER_QUESTION_ENTER_KEY = 'Enter' as const;

export const TEACHER_QUESTION_KEYPAD_ROWS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['0', '.', '+', '⌫'],
  ['(', ')', 'C'],
  [TEACHER_QUESTION_ENTER_KEY],
] as const;

export function mapTeacherQuestionKey(key: string): string {
  if (key === '×') return '*';
  if (key === '÷') return '/';
  return key;
}

export function applyTeacherQuestionKey(current: string, key: string): string {
  if (key === '⌫') return current.slice(0, -1);
  if (key === 'C') return '';
  return current + mapTeacherQuestionKey(key);
}

export function formatTeacherQuestionDisplay(value: string): string {
  return value.replace(/\*/g, '×').replace(/\//g, '÷');
}
