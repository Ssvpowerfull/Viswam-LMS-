import { downloadTextFile } from '@/lib/download-text-file';

export const EXAM_QUESTIONS_CSV_HEADERS =
  'questionText,questionType,subject,marks,negativeMarks,option1,option2,option3,option4,correctAnswer,explanation,questionImage';

export const EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME = 'exam-questions-template.csv';

export function buildExamQuestionsCsvTemplateContent(): string {
  // HUI-067: header only — sample rows used to be imported as real exam questions.
  return `${EXAM_QUESTIONS_CSV_HEADERS}\n`;
}

export function downloadExamQuestionsCsvTemplate(): void {
  void downloadTextFile(
    EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME,
    buildExamQuestionsCsvTemplateContent(),
  );
}
