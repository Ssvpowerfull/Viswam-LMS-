import { Redirect } from 'expo-router';
import { AbacusProgramHubScreen } from '@/src/components/abacus/AbacusProgramHubScreen';
import { useAuth } from '@/src/lib/auth';
import { showStudentLmsAbacusFeatures } from '@/src/lib/product-access';

export default function StudentLmsAbacusIndex() {
  const { user } = useAuth();

  if (!showStudentLmsAbacusFeatures(user)) {
    return <Redirect href="/student/learn" />;
  }

  return <AbacusProgramHubScreen role="student" />;
}
