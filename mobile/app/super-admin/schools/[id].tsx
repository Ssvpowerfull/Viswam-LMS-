import { useLocalSearchParams } from 'expo-router';
import { SuperAdminSchoolWorkspace } from '@/src/components/super-admin/SuperAdminSchoolWorkspace';

/** Native school workspace - Classes / Students / Teachers (no WebView). */
export default function SchoolWorkspaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SuperAdminSchoolWorkspace schoolAdminId={String(id || '')} />;
}
