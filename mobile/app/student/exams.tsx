import { StudentExamsNative } from '@/src/components/student/StudentExamsNative';

/** Native student exams - calls LMS API directly (no WebView). */
export default function StudentExamsScreen() {
  return <StudentExamsNative />;
}
