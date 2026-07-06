import { Redirect, useRouter } from 'expo-router';
import { AbacusAboutScreen } from '@/src/components/abacus/AbacusAboutScreen';
import { useAuth } from '@/src/lib/auth';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';

export default function TeacherLmsAbacusAbout() {
  const router = useRouter();
  const { user } = useAuth();

  if (!showTeacherLmsAbacusFeatures(user)) {
    return <Redirect href="/teacher/learning-paths" />;
  }

  return (
    <AbacusAboutScreen
      badge="Abacus"
      portalRole="teacher"
      onBack={() => router.push(lmsAbacusHubPath('teacher'))}
    />
  );
}
