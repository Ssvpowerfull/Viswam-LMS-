import { useLocalSearchParams } from 'expo-router';
import { WebAppScreen } from '@/src/components/WebAppScreen';

export default function AdminPeriodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <WebAppScreen
      webPath={`/admin/period/${encodeURIComponent(String(id || ''))}`}
      showBack
    />
  );
}
