import { SafeAreaView } from 'react-native-safe-area-context';
import { AdminHomeHub } from '@/src/components/admin/AdminHomeHub';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export default function AdminDashboard() {
  const { colors } = useAppAppearance();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <AdminHomeHub />
    </SafeAreaView>
  );
}
