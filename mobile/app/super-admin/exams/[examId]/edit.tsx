import { useLocalSearchParams } from 'expo-router';
import { SuperAdminExamForm } from '@/src/components/super-admin/SuperAdminExamCreateForm';

type Params = { examId?: string };

export default function SuperAdminExamEditRoute() {
  const { examId } = useLocalSearchParams<Params>();
  return <SuperAdminExamForm examId={String(examId || '')} />;
}
