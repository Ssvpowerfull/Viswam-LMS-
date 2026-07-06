import { Redirect } from 'expo-router';
import { AbacusProgramHubScreen } from '@/src/components/abacus/AbacusProgramHubScreen';
import { useAuth } from '@/src/lib/auth';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';

export default function TeacherLmsAbacusIndex() {
  const { user } = useAuth();

  if (!showTeacherLmsAbacusFeatures(user)) {
    return <Redirect href="/teacher/learning-paths" />;
  }

  return <AbacusProgramHubScreen role="teacher" />;
}
