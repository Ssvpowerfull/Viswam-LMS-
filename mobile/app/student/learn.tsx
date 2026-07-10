import { StreamingLearningPathsScreen } from '@/src/components/learning-paths/StreamingLearningPathsScreen';

/** Student My Programs — product → folders → videos (same as admin/teacher). */
export default function StudentLearn() {
  return <StreamingLearningPathsScreen audience="student" resetOnFocus />;
}
