// HUI-067: question stems printed in the exam-questions CSV template shipped before this fix. Copies people
// already downloaded still contain them, so an unedited sample row must never become a real exam question.
const PUBLISHED_SAMPLE_QUESTIONS = new Set([
  'what is 2 + 2?',
  'what is 15 + 27?',
  'see the diagram and choose the correct option',
]);

export function isPublishedSampleQuestion(questionText) {
  return PUBLISHED_SAMPLE_QUESTIONS.has(String(questionText ?? '').trim().replace(/\s+/g, ' ').toLowerCase());
}

export const PUBLISHED_SAMPLE_QUESTION_ERROR =
  'this is the sample question from the CSV template — delete the example rows before uploading';
