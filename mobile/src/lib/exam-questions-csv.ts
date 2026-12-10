import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';

export const EXAM_QUESTIONS_CSV_HEADERS =
  'questionText,questionType,subject,marks,negativeMarks,option1,option2,option3,option4,correctAnswer,explanation,questionImage';

export const EXAM_QUESTIONS_CSV_EXAMPLE_MCQ =
  '"What is 2 + 2?",mcq,maths,4,1,3,4,5,6,2,"Basic addition",';

export const EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER =
  '"What is 15 + 27?",integer,maths,4,1,,,,,42,"Integer answer only",';

export const EXAM_QUESTIONS_CSV_EXAMPLE_IMAGE =
  '"See the diagram and choose the correct option",mcq,physics,4,1,Option A,Option B,Option C,Option D,Option A,"Diagram question",https://example.com/question-diagram.png';

export const EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME = 'exam-questions-template.csv';

function buildTemplateContent(): string {
  return [
    EXAM_QUESTIONS_CSV_HEADERS,
    EXAM_QUESTIONS_CSV_EXAMPLE_MCQ,
    EXAM_QUESTIONS_CSV_EXAMPLE_INTEGER,
    EXAM_QUESTIONS_CSV_EXAMPLE_IMAGE,
    '',
  ].join('\n');
}

function triggerWebDownload(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadExamQuestionsCsvTemplate(): Promise<void> {
  const filename = EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME;
  const content = buildTemplateContent();

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerWebDownload(url, filename);
    URL.revokeObjectURL(url);
    return;
  }

  await saveCsvToDevice(filename, content, 'Save exam questions template', 'share');
}
