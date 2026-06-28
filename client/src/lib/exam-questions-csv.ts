/** Bulk exam-question upload — matches superAdminExamController bulkUploadQuestions. */

export const EXAM_QUESTIONS_CSV_HEADERS =
  'questionText,questionType,subject,marks,negativeMarks,option1,option2,option3,option4,correctAnswer,explanation';

export const EXAM_QUESTIONS_CSV_EXAMPLE_MCQ =
  '"What is 2 + 2?",mcq,maths,4,1,3,4,5,6,2,"Basic addition"';

export const EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER =
  '"What is 15 + 27?",integer,maths,4,1,,,,,42,"Integer answer only"';

export const EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME = 'exam-questions-template.csv';

export function buildExamQuestionsCsvTemplateContent(): string {
  return [
    EXAM_QUESTIONS_CSV_HEADERS,
    EXAM_QUESTIONS_CSV_EXAMPLE_MCQ,
    EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER,
    '',
  ].join('\n');
}

export function downloadExamQuestionsCsvTemplate(): void {
  const content = buildExamQuestionsCsvTemplateContent();
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
