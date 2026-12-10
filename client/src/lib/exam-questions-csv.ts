import { downloadTextFile } from '@/lib/download-text-file';

export const EXAM_QUESTIONS_CSV_HEADERS =
  'questionText,questionType,subject,marks,negativeMarks,option1,option2,option3,option4,correctAnswer,explanation,questionImage';

export const EXAM_QUESTIONS_CSV_EXAMPLE_MCQ =
  '"What is 2 + 2?",mcq,maths,4,1,3,4,5,6,2,"Basic addition",';

export const EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER =
  '"What is 15 + 27?",integer,maths,4,1,,,,,42,"Integer answer only",';

export const EXAM_QUESTIONS_CSV_EXAMPLE_IMAGE =
  '"See the diagram and choose the correct option",mcq,physics,4,1,Option A,Option B,Option C,Option D,Option A,"Diagram question",https://example.com/question-diagram.png';

export const EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME = 'exam-questions-template.csv';

export function buildExamQuestionsCsvTemplateContent(): string {
  return [
    EXAM_QUESTIONS_CSV_HEADERS,
    EXAM_QUESTIONS_CSV_EXAMPLE_MCQ,
    EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER,
    EXAM_QUESTIONS_CSV_EXAMPLE_IMAGE,
    '',
  ].join('\n');
}

export function downloadExamQuestionsCsvTemplate(): void {
  void downloadTextFile(
    EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME,
    buildExamQuestionsCsvTemplateContent(),
  );
}
