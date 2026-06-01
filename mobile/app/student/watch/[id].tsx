import { useLocalSearchParams } from 'expo-router';
import { WebAppScreen } from '@/src/components/WebAppScreen';

export default function StudentWatch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <WebAppScreen
      webPath={`/edu-ott/watch/${encodeURIComponent(String(id || ''))}`}
      showBack
    />
  );
}
