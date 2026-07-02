import { useRouter } from 'expo-router';
import { AbacusAboutScreen } from '@/src/components/abacus/AbacusAboutScreen';
import { useAuth } from '@/src/lib/auth';
import { isLmsAbacusEmbed } from '@/src/lib/product-access';

export default function AbacusTeacherAbout() {
  const router = useRouter();
  const { user } = useAuth();
  const fromLms = isLmsAbacusEmbed(user);

  return (
    <AbacusAboutScreen
      badge="Abacus Teacher"
      portalRole="teacher"
      onBack={fromLms ? () => router.back() : undefined}
    />
  );
}
