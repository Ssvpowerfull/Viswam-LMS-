import { useRouter } from 'expo-router';
import { AbacusAboutScreen } from '@/src/components/abacus/AbacusAboutScreen';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';

export default function AdminLmsAbacusAbout() {
  const router = useRouter();

  return (
    <AbacusAboutScreen
      badge="Abacus"
      onBack={() => router.push(lmsAbacusHubPath('admin'))}
    />
  );
}
