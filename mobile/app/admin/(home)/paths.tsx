import { StreamingLearningPathsScreen } from '@/src/components/learning-paths/StreamingLearningPathsScreen';

/** Paths drill-down from Dashboard — does not switch to My Classes tab. */
export default function AdminHomePathsScreen() {
  return <StreamingLearningPathsScreen audience="admin" fromHomeStack />;
}
