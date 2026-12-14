import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';

export const EXAM_QUESTIONS_CSV_HEADERS =
  'questionText,questionType,subject,marks,negativeMarks,option1,option2,option3,option4,correctAnswer,explanation,questionImage';

export const EXAM_QUESTIONS_CSV_TEMPLATE_FILENAME = 'exam-questions-template.csv';

function buildTemplateContent(): string {
  // HUI-067: header only — sample rows used to be imported as real exam questions.
  return `${EXAM_QUESTIONS_CSV_HEADERS}\n`;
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
