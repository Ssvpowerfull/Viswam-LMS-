import { useLocalSearchParams } from 'expo-router';
import { PeriodDetailView } from '@/src/components/PeriodDetailView';

export default function AdminPeriodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return null;
  return <PeriodDetailView periodId={String(id)} mode="admin" />;
}
