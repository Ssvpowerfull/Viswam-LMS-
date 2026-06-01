import { useLocalSearchParams } from 'expo-router';
import { PeriodDetailView } from '@/src/components/PeriodDetailView';

/** Student period detail — native inline PDF/video (works offline from cached API). */
export default function StudentPeriodDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return null;
  return <PeriodDetailView periodId={String(id)} mode="student" readOnly />;
}
