import { StreamingLearningPathsScreen } from '@/src/components/learning-paths/StreamingLearningPathsScreen';

type Props = {
  resetOnFocus?: boolean;
};

export function AdminLearningPathsScreen({ resetOnFocus }: Props) {
  return <StreamingLearningPathsScreen audience="admin" resetOnFocus={resetOnFocus} />;
}
