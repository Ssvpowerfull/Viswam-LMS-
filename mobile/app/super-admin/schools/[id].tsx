import { useLocalSearchParams } from 'expo-router';
import { WebAppScreen } from '@/src/components/WebAppScreen';

/** Full web school workspace (classes, users, teachers). */
export default function SchoolWorkspaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const schoolId = encodeURIComponent(String(id || ''));

  return (
    <WebAppScreen
      webPath={`/super-admin/schools/${schoolId}`}
      showBack
      backFallbackHref="/super-admin/schools"
    />
  );
}
