import { useRouter } from 'expo-router';
import { AbacusAboutScreen } from '@/src/components/abacus/AbacusAboutScreen';

export default function StudentLmsAbacusAbout() {
  const router = useRouter();

  return (
    <AbacusAboutScreen
      badge="Abacus"
      portalRole="student"
      onBack={() => router.back()}
    />
  );
}
