import { useLocalSearchParams } from 'expo-router';
import { SuperAdminSchoolAnalyticsDetail } from '@/src/components/super-admin/SuperAdminSchoolAnalyticsDetail';

export default function SuperAdminSchoolAnalyticsScreen() {
  const { schoolId, schoolName } = useLocalSearchParams<{
    schoolId: string;
    schoolName?: string;
  }>();

  return (
    <SuperAdminSchoolAnalyticsDetail
      schoolId={String(schoolId || '')}
      initialSchoolName={schoolName ? String(schoolName) : undefined}
    />
  );
}
