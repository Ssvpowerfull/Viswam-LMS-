import { Redirect, useRouter } from 'expo-router';
import { AbacusAboutScreen } from '@/src/components/abacus/AbacusAboutScreen';
import { useAuth } from '@/src/lib/auth';
import { showStudentLmsAbacusFeatures } from '@/src/lib/product-access';

export default function StudentLmsAbacusAbout() {
  const router = useRouter();
  const { user } = useAuth();

  if (!showStudentLmsAbacusFeatures(user)) {
    return <Redirect href="/student/learn" />;
  }

  return (
    <AbacusAboutScreen
      badge="Abacus"
      portalRole="student"
      onBack={() => router.back()}
    />
  );
}
