import { useLocalSearchParams } from 'expo-router';
import { PeriodDetailView } from '@/src/components/PeriodDetailView';

export default function TeacherPeriodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PeriodDetailView periodId={String(id || '')} mode="teacher" readOnly />;
}
