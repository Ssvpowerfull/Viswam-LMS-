import { StreamingLearningPathsScreen } from '@/src/components/learning-paths/StreamingLearningPathsScreen';

/** Paths drill-down from Home — does not switch to My Classes tab. */
export default function TeacherHomePathsScreen() {
  return <StreamingLearningPathsScreen audience="teacher" fromHomeStack />;
}
